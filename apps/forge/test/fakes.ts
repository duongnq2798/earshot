import type { LlmAnswer, LlmRequest } from '@earshot/engine';
import type { DemoState } from '../src/domain/demo-state';
import type { EarshotProperty, FindingRow } from '../src/domain/finding';
import { mapSnapshot, type RawRequest, type RequestSnapshot } from '../src/domain/jsm-map';
import {
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_HEALTH,
  DEFAULT_PROJECT_SETTINGS,
  type GlobalSettings,
  type Health,
  type ProjectSettings,
} from '../src/domain/settings';
import type {
  ConfirmJob,
  Deps,
  FindingStore,
  Identity,
  LiveEvent,
  VisibleIssue,
} from '../src/ports';

import { FakeDemo } from './fake-demo';
import { comment, fixture, NOW, type RequestFixture } from './fixtures';

export * from './fixtures';

export class MemoryFindings implements FindingStore {
  rows = new Map<string, FindingRow>();
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
  async forIssue(issueKey: string) {
    return [...this.rows.values()].filter((r) => r.issueKey === issueKey);
  }
  async claim(id: string, from: FindingRow['status'], to: FindingRow['status'], nowIso: string) {
    const row = this.rows.get(id);
    if (!row || row.status !== from) return false;
    this.rows.set(id, { ...row, status: to, updatedAt: nowIso });
    return true;
  }
  async openInProject(projectKey: string, sinceIso: string) {
    return [...this.rows.values()].filter(
      (r) =>
        r.projectKey === projectKey &&
        r.status === 'open' &&
        (r.kind === 'silent_outside' || r.createdAt >= sinceIso),
    );
  }
  async madePublicComments(issueKey: string) {
    return new Set(
      [...this.rows.values()]
        .filter((r) => r.issueKey === issueKey && r.clearReason === 'made_public')
        .map((r) => String(r.commentId)),
    );
  }
  async save(row: FindingRow) {
    this.rows.set(row.id, row);
  }
  async deleteOlderThan(iso: string) {
    let n = 0;
    for (const [id, row] of this.rows) {
      if (row.createdAt < iso) {
        this.rows.delete(id);
        n += 1;
      }
    }
    return n;
  }
  async deleteProject(projectKey: string) {
    let n = 0;
    for (const [id, row] of this.rows) {
      if (row.projectKey === projectKey) {
        this.rows.delete(id);
        n += 1;
      }
    }
    return n;
  }
}

export interface Fakes {
  deps: Deps;
  findings: MemoryFindings;
  requests: Map<string, RequestFixture>;
  /** Requests the calling user cannot see (load as 'user' and search.visible skip them). */
  hidden: Set<string>;
  cache: Map<string, LlmAnswer | null>;
  /** When each cache entry was written. */
  cacheAt: Map<string, string>;
  usage: Map<string, number>;
  settings: {
    project: Map<string, ProjectSettings>;
    global: GlobalSettings;
    health: Health;
    demo: DemoState | null;
    demoCustomers: Record<string, string>;
  };
  llmCalls: LlmRequest[];
  llmReply: { value: string | Error };
  queued: ConfirmJob[];
  published: LiveEvent[];
  posted: { issueKey: string; text: string }[];
  properties: Map<string, EarshotProperty>;
  openKeys: string[];
  /** What a JQL search as the user finds (before visibility), and the JQL it was given. */
  recentKeys: string[];
  recentJql: string[];
  clock: { now: string };
  logs: { level: string; message: string; data?: Record<string, unknown> }[];
  demo: FakeDemo;
}

export function makeFakes(): Fakes {
  const findings = new MemoryFindings();
  const f: Omit<Fakes, 'deps'> = {
    findings,
    requests: new Map(),
    hidden: new Set(),
    cache: new Map(),
    cacheAt: new Map(),
    usage: new Map(),
    settings: {
      project: new Map(),
      global: { ...DEFAULT_GLOBAL_SETTINGS },
      health: DEFAULT_HEALTH,
      demo: null,
      demoCustomers: {},
    },
    llmCalls: [],
    llmReply: { value: '{"verdict":"customer","quote":"your laptop"}' },
    queued: [],
    published: [],
    posted: [],
    properties: new Map(),
    openKeys: [],
    recentKeys: [],
    recentJql: [],
    clock: { now: NOW },
    logs: [],
    demo: undefined as unknown as FakeDemo,
  };
  f.demo = new FakeDemo(f);
  let nextComment = 90000;
  const deps: Deps = {
    log: {
      info: (message, data) => f.logs.push({ level: 'info', message, data }),
      warn: (message, data) => f.logs.push({ level: 'warn', message, data }),
    },
    clock: { now: () => f.clock.now },
    findings,
    cache: {
      get: async (hash) => (f.cache.has(hash) ? (f.cache.get(hash) ?? null) : undefined),
      set: async (hash, answer, now) => {
        f.cache.set(hash, answer);
        f.cacheAt.set(hash, now);
      },
      deleteOlderThan: async (iso) => {
        let deleted = 0;
        for (const [hash, at] of f.cacheAt) {
          if (at < iso) {
            f.cache.delete(hash);
            f.cacheAt.delete(hash);
            deleted += 1;
          }
        }
        return deleted;
      },
    },
    usage: {
      count: async (day) => f.usage.get(day) ?? 0,
      increment: async (day) => {
        f.usage.set(day, (f.usage.get(day) ?? 0) + 1);
      },
    },
    settings: {
      project: async (key) => f.settings.project.get(key) ?? DEFAULT_PROJECT_SETTINGS,
      saveProject: async (key, value) => {
        f.settings.project.set(key, value);
      },
      global: async () => f.settings.global,
      saveGlobal: async (value) => {
        f.settings.global = value;
      },
      health: async () => f.settings.health,
      saveHealth: async (value) => {
        f.settings.health = value;
      },
      // Copies, like a store: a service must save to change what is kept.
      demo: async () => structuredClone(f.settings.demo),
      saveDemo: async (value) => {
        f.settings.demo = structuredClone(value);
      },
      demoCustomers: async () => ({ ...f.settings.demoCustomers }),
      saveDemoCustomers: async (value) => {
        f.settings.demoCustomers = { ...value };
      },
    },
    llm: {
      complete: async (request) => {
        f.llmCalls.push(request);
        if (f.llmReply.value instanceof Error) throw f.llmReply.value;
        return f.llmReply.value;
      },
    },
    queue: {
      pushConfirm: async (job) => {
        f.queued.push(job);
      },
    },
    realtime: {
      publish: async (event) => {
        f.published.push(event);
      },
    },
    requests: {
      load: async (issueKey: string, identity: Identity): Promise<RequestSnapshot | null> => {
        const raw = f.requests.get(issueKey);
        if (!raw || (identity === 'user' && f.hidden.has(issueKey))) return null;
        const request: RawRequest = {
          ...raw,
          madePublic: await findings.madePublicComments(issueKey),
        };
        return mapSnapshot(request);
      },
    },
    poster: {
      postPublic: async (issueKey, text) => {
        f.posted.push({ issueKey, text });
        const raw = f.requests.get(issueKey);
        nextComment += 1;
        const id = String(nextComment);
        raw?.comments.push(comment(id, text, { isPublic: true, created: NOW }));
        return id;
      },
    },
    search: {
      visible: async (keys) => {
        const map = new Map<string, VisibleIssue>();
        for (const key of keys) {
          const raw = f.requests.get(key);
          if (!raw || f.hidden.has(key)) continue;
          const status = raw.issue.fields.status as { statusCategory?: { key?: string } };
          map.set(key, {
            key,
            summary: String(raw.issue.fields.summary ?? ''),
            done: status?.statusCategory?.key === 'done',
          });
        }
        return map;
      },
      openRequests: async (limit) => f.openKeys.slice(0, limit),
      recent: async (jql, limit) => {
        f.recentJql.push(jql);
        return f.recentKeys.filter((k) => !f.hidden.has(k)).slice(0, limit);
      },
    },
    property: {
      set: async (issueKey, value) => {
        f.properties.set(issueKey, value);
      },
    },
    projects: {
      serviceProjects: async () => [{ key: 'HR', name: 'Human Resources' }],
      isAdmin: async () => true,
    },
    demo: f.demo,
  };
  // The same object the closures above read, so a test can reassign any field.
  return Object.assign(f, { deps });
}

/** Adds a request to the fakes and returns its fixture so a test can change it later. */
export function addRequest(f: Fakes, overrides: Partial<RequestFixture> = {}): RequestFixture {
  const raw = fixture(overrides);
  f.requests.set(raw.issue.key, raw);
  return raw;
}
