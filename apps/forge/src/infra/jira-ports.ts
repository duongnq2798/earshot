import { route } from '@forge/api';
import { DEMO_PROPERTY_KEY } from '../domain/demo-shift';
import type { EarshotProperty } from '../domain/finding';
import {
  ISSUE_KEY_RE,
  mapSnapshot,
  type RawComment,
  type RawHistory,
  type RawIssue,
  type RawStatus,
  type RequestSnapshot,
} from '../domain/jsm-map';
import { PROPERTY_KEY } from '../keys';
import type {
  FindingStore,
  Identity,
  Logger,
  PosterPort,
  ProjectsPort,
  PropertyPort,
  RequestPort,
  SearchPort,
  ServiceProject,
  VisibleIssue,
} from '../ports';
import { errorName } from '../services/errors';
import { type JiraAs, type JiraClient, JiraError, ok } from './jira';

/** Long requests are read in pages, oldest first; past this many pages the newest part is left out. */
const MAX_PAGES = 5;

async function pages<T>(
  jira: JiraClient,
  page: (start: number) => ReturnType<typeof route>,
  list: (body: Record<string, unknown>) => unknown,
  what: string,
): Promise<T[] | null> {
  const all: T[] = [];
  for (let n = 0, start = 0; n < MAX_PAGES; n += 1) {
    const reply = await jira.request(page(start));
    if (reply.status === 404 || reply.status === 403) return null;
    if (!ok(reply)) throw new JiraError(reply.status, what);
    const body = (reply.body ?? {}) as Record<string, unknown>;
    const items = list(body);
    if (!Array.isArray(items) || items.length === 0) break;
    all.push(...(items as T[]));
    start += items.length;
    const total = typeof body.total === 'number' ? body.total : null;
    if (body.isLast === true || body.isLastPage === true || (total !== null && start >= total)) {
      break;
    }
  }
  return all;
}

export class ForgeRequests implements RequestPort {
  constructor(
    private readonly jiraAs: JiraAs,
    private readonly findings: FindingStore,
  ) {}

  async load(issueKey: string, identity: Identity): Promise<RequestSnapshot | null> {
    if (!ISSUE_KEY_RE.test(issueKey)) return null;
    const jira = this.jiraAs(identity);
    const issueReply = await jira.request(
      route`/rest/api/3/issue/${issueKey}?fields=*all&expand=names&properties=${DEMO_PROPERTY_KEY}`,
    );
    if (issueReply.status === 404 || issueReply.status === 403) return null;
    if (!ok(issueReply)) throw new JiraError(issueReply.status, 'issue read');
    const issue = issueReply.body as RawIssue;
    // Not a service request (or not visible as one): servicedeskapi answers 404.
    const statuses = await pages<RawStatus>(
      jira,
      (start) => route`/rest/servicedeskapi/request/${issueKey}/status?start=${start}&limit=50`,
      (body) => body.values,
      'status history read',
    );
    if (statuses === null) return null;
    const histories = await pages<RawHistory>(
      jira,
      (start) => route`/rest/api/3/issue/${issueKey}/changelog?startAt=${start}&maxResults=100`,
      (body) => body.values,
      'changelog read',
    );
    const comments = await pages<RawComment>(
      jira,
      (start) =>
        route`/rest/api/3/issue/${issueKey}/comment?startAt=${start}&maxResults=100&orderBy=created`,
      (body) => body.comments,
      'comment read',
    );
    return mapSnapshot({
      issue,
      statuses,
      histories: histories ?? [],
      comments: comments ?? [],
      madePublic: await this.findings.madePublicComments(issue.key),
    });
  }
}

export class ForgePoster implements PosterPort {
  constructor(private readonly jiraAs: JiraAs) {}

  async postPublic(issueKey: string, text: string): Promise<string> {
    const reply = await this.jiraAs('user').request(
      route`/rest/servicedeskapi/request/${issueKey}/comment`,
      { method: 'POST', body: { body: text, public: true } },
    );
    if (!ok(reply)) throw new JiraError(reply.status, 'reply post');
    return String((reply.body as { id?: unknown } | null)?.id ?? '');
  }
}

const OPEN_REQUESTS_JQL =
  '"Request Type" is not EMPTY AND statusCategory != Done ORDER BY updated DESC';

export class ForgeSearch implements SearchPort {
  constructor(private readonly jiraAs: JiraAs) {}

  async visible(keys: string[]): Promise<Map<string, VisibleIssue>> {
    const found = new Map<string, VisibleIssue>();
    const valid = keys.filter((k) => ISSUE_KEY_RE.test(k));
    for (let i = 0; i < valid.length; i += 100) {
      // Bulk fetch as the user returns only the requests that user may see.
      const reply = await this.jiraAs('user').request(route`/rest/api/3/issue/bulkfetch`, {
        method: 'POST',
        body: { issueIdsOrKeys: valid.slice(i, i + 100), fields: ['summary', 'status'] },
      });
      if (!ok(reply)) throw new JiraError(reply.status, 'visibility check');
      const issues = ((reply.body as { issues?: unknown[] } | null)?.issues ?? []) as {
        key: string;
        fields?: { summary?: string; status?: { statusCategory?: { key?: string } } };
      }[];
      for (const issue of issues) {
        found.set(issue.key, {
          key: issue.key,
          summary: issue.fields?.summary ?? '',
          done: issue.fields?.status?.statusCategory?.key === 'done',
        });
      }
    }
    return found;
  }

  async openRequests(limit: number): Promise<string[]> {
    const keys: string[] = [];
    let nextPageToken: string | undefined;
    while (keys.length < limit) {
      const reply = await this.jiraAs('app').request(route`/rest/api/3/search/jql`, {
        method: 'POST',
        body: {
          jql: OPEN_REQUESTS_JQL,
          fields: ['key'],
          maxResults: Math.min(100, limit - keys.length),
          ...(nextPageToken ? { nextPageToken } : {}),
        },
      });
      if (!ok(reply)) throw new JiraError(reply.status, 'open request search');
      const body = (reply.body ?? {}) as { issues?: { key: string }[]; nextPageToken?: string };
      keys.push(...(body.issues ?? []).map((i) => i.key));
      if (!body.nextPageToken || (body.issues ?? []).length === 0) break;
      nextPageToken = body.nextPageToken;
    }
    return keys.slice(0, limit);
  }

  async recent(jql: string, limit: number): Promise<string[]> {
    const reply = await this.jiraAs('user').request(route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: { jql, fields: ['key'], maxResults: limit },
    });
    if (!ok(reply)) throw new JiraError(reply.status, 'request search');
    const issues = (reply.body as { issues?: { key: string }[] } | null)?.issues ?? [];
    return issues.map((i) => i.key).slice(0, limit);
  }
}

export class ForgeProperty implements PropertyPort {
  constructor(
    private readonly jiraAs: JiraAs,
    private readonly log: Logger,
  ) {}

  /** A failed write is logged, never thrown: the finding itself is already saved. */
  async set(issueKey: string, value: EarshotProperty): Promise<void> {
    try {
      const reply = await this.jiraAs('app').request(
        route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`,
        { method: 'PUT', body: value },
      );
      if (!ok(reply))
        this.log.warn('issue property write failed', { issueKey, status: reply.status });
    } catch (error) {
      this.log.warn('issue property write failed', { issueKey, error: errorName(error) });
    }
  }
}

export class ForgeProjects implements ProjectsPort {
  constructor(private readonly jiraAs: JiraAs) {}

  async serviceProjects(): Promise<ServiceProject[]> {
    const reply = await this.jiraAs('user').request(
      route`/rest/servicedeskapi/servicedesk?limit=100`,
    );
    if (!ok(reply)) throw new JiraError(reply.status, 'service project list');
    const values = ((reply.body as { values?: unknown[] } | null)?.values ?? []) as {
      projectKey?: string;
      projectName?: string;
    }[];
    return values.flatMap((v) =>
      v.projectKey ? [{ key: v.projectKey, name: v.projectName ?? v.projectKey }] : [],
    );
  }

  async isAdmin(): Promise<boolean> {
    const reply = await this.jiraAs('user').request(
      route`/rest/api/3/mypermissions?permissions=ADMINISTER`,
    );
    if (!ok(reply)) return false;
    const body = reply.body as { permissions?: { ADMINISTER?: { havePermission?: boolean } } };
    return body?.permissions?.ADMINISTER?.havePermission === true;
  }
}
