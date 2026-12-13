import { route } from '@forge/api';
import type { DemoCommentKind } from '../domain/demo-data';
import { DEMO_PROPERTY_KEY, type DemoMark } from '../domain/demo-shift';
import type { DemoDesk, DemoPort, NewDemoRequest } from '../ports';
import { type JiraAs, type JiraClient, JiraError, ok, type Reply } from './jira';

const check = (reply: Reply, what: string): unknown => {
  if (!ok(reply)) throw new JiraError(reply.status, what);
  return reply.body;
};

const obj = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(obj) : [];

/** Any request type but the one JSM keeps for email, which has no portal form. */
export function pickRequestType(values: { id: string; name: string }[]): string | null {
  const usable = values.find((v) => !/email/i.test(v.name)) ?? values[0];
  return usable?.id ?? null;
}

/** The request's Organizations field (JSM's customer organization custom field). */
/** Tries of a tagged address (`name+2@…` to `name+5@…`) for a customer email already taken. */
const DEMO_EMAIL_TAGS = 5;
/** Organizations are listed 50 at a time, up to 1,000, before Earshot creates one. */
const ORGANIZATION_PAGE = 50;
const ORGANIZATION_SCAN_MAX = 1000;

export function organizationsFieldOf(fields: unknown): string | null {
  const isOrganizations = (f: Record<string, unknown>) => {
    const schema = obj(f.schema);
    return (
      schema.items === 'sd-customerorganization' ||
      String(schema.custom ?? '').endsWith(':sd-customer-organizations')
    );
  };
  const items = list(fields);
  const found = items.find(isOrganizations) ?? items.find((f) => f.name === 'Organizations');
  return typeof found?.id === 'string' ? found.id : null;
}

/** Plain text as an Atlassian document: one paragraph per line. */
export function adfOf(text: string): unknown {
  return {
    type: 'doc',
    version: 1,
    content: text
      .split('\n')
      .map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })),
  };
}

/** Wants a resolution when moved to Done: the transition screen asks for it. */
const wantsResolution = (body: unknown) =>
  JSON.stringify(body ?? '')
    .toLowerCase()
    .includes('resolution');

export class ForgeDemo implements DemoPort {
  constructor(private readonly jiraAs: JiraAs) {}

  /** Writes a person makes on a request (raise, share, mark, reply, note, resolve): as the admin. */
  private get user(): JiraClient {
    return this.jiraAs('user');
  }

  /**
   * Project, customer and organization administration: as the app. Live, asUser() on the project
   * endpoints answered NEEDS_AUTHENTICATION_ERR after consent while issue calls as the user
   * answered 200 (p3 decisions row 11).
   */
  private get app(): JiraClient {
    return this.jiraAs('app');
  }

  async keyTaken(key: string): Promise<boolean> {
    // GET project/{key} answers 404 for a project in the trash, which still holds the key.
    const reply = await this.app.request(route`/rest/api/3/projectvalidate/key?key=${key}`);
    check(reply, 'project key check');
    const errors = (reply.body as { errors?: { projectKey?: unknown } } | null)?.errors;
    return typeof errors?.projectKey === 'string' && errors.projectKey.length > 0;
  }

  async createProject(input: {
    key: string;
    name: string;
    template: string;
    leadAccountId: string;
  }): Promise<void> {
    check(
      await this.app.request(route`/rest/api/3/project`, {
        method: 'POST',
        body: {
          key: input.key,
          name: input.name,
          projectTypeKey: 'service_desk',
          projectTemplateKey: input.template,
          leadAccountId: input.leadAccountId,
        },
      }),
      'project create',
    );
  }

  async desk(projectKey: string): Promise<DemoDesk> {
    const desks = list(
      obj(
        check(
          await this.app.request(route`/rest/servicedeskapi/servicedesk?limit=100`),
          'service desk list',
        ),
      ).values,
    );
    const desk = desks.find((d) => d.projectKey === projectKey);
    if (!desk) throw new Error(`No service desk for ${projectKey}.`);
    const serviceDeskId = String(desk.id);
    const types = list(
      obj(
        check(
          await this.app.request(
            route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/requesttype?limit=50`,
          ),
          'request type list',
        ),
      ).values,
    ).map((t) => ({ id: String(t.id), name: String(t.name ?? '') }));
    const requestTypeId = pickRequestType(types);
    if (!requestTypeId) throw new Error(`${projectKey} has no request type.`);
    const fields = check(await this.app.request(route`/rest/api/3/field`), 'field list');
    return { serviceDeskId, requestTypeId, organizationsField: organizationsFieldOf(fields) };
  }

  async organization(name: string): Promise<{ id: string; created: boolean }> {
    // POST with an existing name answers with that organization: look first, so Remove demo data
    // never deletes one the site already had (organization delete has no trash).
    for (let start = 0; start < ORGANIZATION_SCAN_MAX; start += ORGANIZATION_PAGE) {
      const page = obj(
        check(
          await this.app.request(
            route`/rest/servicedeskapi/organization?start=${start}&limit=${ORGANIZATION_PAGE}`,
          ),
          'organization list',
        ),
      );
      const values = Array.isArray(page.values) ? page.values.map(obj) : [];
      const found = values.find((o) => o.name === name);
      if (found) return { id: String(found.id), created: false };
      if (page.isLastPage !== false || values.length === 0) break;
    }
    const body = obj(
      check(
        await this.app.request(route`/rest/servicedeskapi/organization`, {
          method: 'POST',
          body: { name },
        }),
        'organization create',
      ),
    );
    return { id: String(body.id), created: true };
  }

  async shareOrganization(serviceDeskId: string, organizationId: string): Promise<void> {
    check(
      await this.app.request(
        route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/organization`,
        {
          method: 'POST',
          body: { organizationId: Number(organizationId) },
        },
      ),
      'organization share',
    );
  }

  async customer(email: string, displayName: string): Promise<string> {
    const created = await this.app.request(route`/rest/servicedeskapi/customer`, {
      method: 'POST',
      body: { email, displayName },
    });
    if (ok(created)) return String(obj(created.body).accountId);
    if (created.status !== 400 && created.status !== 409) {
      throw new JiraError(created.status, 'customer create');
    }
    // The email already has an account that Earshot has no record of (for example after an
    // uninstall cleared its storage), and Jira's user search does not find portal customers by
    // email. A tagged example.com address gives a fresh fictional customer instead.
    const [local, domain] = email.split('@');
    for (let tag = 2; tag <= DEMO_EMAIL_TAGS; tag += 1) {
      const retry = await this.app.request(route`/rest/servicedeskapi/customer`, {
        method: 'POST',
        body: { email: `${local}+${tag}@${domain}`, displayName },
      });
      if (ok(retry)) return String(obj(retry.body).accountId);
      if (retry.status !== 400 && retry.status !== 409) {
        throw new JiraError(retry.status, 'customer create');
      }
    }
    throw new Error('Every address for a demo customer already has an account.');
  }

  async addCustomers(serviceDeskId: string, accountIds: string[]): Promise<void> {
    check(
      await this.app.request(route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/customer`, {
        method: 'POST',
        body: { accountIds },
      }),
      'customer add',
    );
  }

  async addToOrganization(organizationId: string, accountIds: string[]): Promise<void> {
    check(
      await this.app.request(route`/rest/servicedeskapi/organization/${organizationId}/user`, {
        method: 'POST',
        body: { accountIds },
      }),
      'organization member add',
    );
  }

  async raise(input: NewDemoRequest): Promise<{ issueKey: string; issueId: string }> {
    const body = obj(
      check(
        await this.user.request(route`/rest/servicedeskapi/request`, {
          method: 'POST',
          body: {
            serviceDeskId: input.serviceDeskId,
            requestTypeId: input.requestTypeId,
            requestFieldValues: { summary: input.summary, description: input.description },
            raiseOnBehalfOf: input.onBehalfOf,
            requestParticipants: input.participants,
          },
        }),
        'request create',
      ),
    );
    return { issueKey: String(body.issueKey), issueId: String(body.issueId) };
  }

  async share(issueKey: string, organizationsField: string, organizationId: string): Promise<void> {
    check(
      await this.user.request(route`/rest/api/3/issue/${issueKey}`, {
        method: 'PUT',
        body: { fields: { [organizationsField]: [Number(organizationId)] } },
      }),
      'request share',
    );
  }

  async mark(issueKey: string, mark: DemoMark): Promise<void> {
    check(
      await this.user.request(
        route`/rest/api/3/issue/${issueKey}/properties/${DEMO_PROPERTY_KEY}`,
        {
          method: 'PUT',
          body: mark,
        },
      ),
      'demo mark',
    );
  }

  async comment(issueKey: string, text: string, kind: DemoCommentKind): Promise<void> {
    if (kind === 'app-internal') {
      // Posted by the app itself, standing in for a bot; the app's own comments fire no trigger.
      check(
        await this.jiraAs('app').request(route`/rest/api/3/issue/${issueKey}/comment`, {
          method: 'POST',
          body: {
            body: adfOf(text),
            properties: [{ key: 'sd.public.comment', value: { internal: true } }],
          },
        }),
        'app note',
      );
      return;
    }
    check(
      await this.user.request(route`/rest/servicedeskapi/request/${issueKey}/comment`, {
        method: 'POST',
        body: { body: text, public: kind === 'public' },
      }),
      'demo comment',
    );
  }

  async resolve(issueKey: string): Promise<void> {
    const body = obj(
      check(
        await this.user.request(
          route`/rest/api/3/issue/${issueKey}/transitions?expand=transitions.fields`,
        ),
        'transition list',
      ),
    );
    const toDone = list(body.transitions).filter(
      (t) => obj(obj(obj(t.to).statusCategory)).key === 'done',
    );
    const done = toDone.find((t) => !/cancel/i.test(String(t.name ?? ''))) ?? toDone[0];
    if (!done) throw new Error(`No transition to a done status on ${issueKey}.`);
    const allowed = list(obj(obj(done.fields).resolution).allowedValues);
    const pick = allowed.find((v) => v.name === 'Done') ?? allowed[0];
    const resolution = pick ? { id: String(pick.id) } : null;
    const post = (fields?: Record<string, unknown>) =>
      this.user.request(route`/rest/api/3/issue/${issueKey}/transitions`, {
        method: 'POST',
        body: { transition: { id: String(done.id) }, ...(fields ? { fields } : {}) },
      });
    let reply = await post(resolution ? { resolution } : undefined);
    if (reply.status === 400 && wantsResolution(reply.body)) {
      reply = await post({ resolution: { name: 'Done' } });
    }
    check(reply, 'resolve');
  }

  async deleteProject(key: string): Promise<void> {
    const reply = await this.app.request(route`/rest/api/3/project/${key}?enableUndo=true`, {
      method: 'DELETE',
    });
    if (reply.status !== 404) check(reply, 'project delete');
  }

  async deleteOrganization(id: string): Promise<void> {
    const reply = await this.app.request(route`/rest/servicedeskapi/organization/${id}`, {
      method: 'DELETE',
    });
    if (reply.status !== 404) check(reply, 'organization delete');
  }
}
