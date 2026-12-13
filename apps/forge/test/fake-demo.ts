import type { DemoCommentKind } from '../src/domain/demo-data';
import { DEMO_PROPERTY_KEY, type DemoMark } from '../src/domain/demo-shift';
import type { RawUser } from '../src/domain/jsm-map';
import type { DemoDesk, DemoPort, NewDemoRequest } from '../src/ports';
import { AGENT, comment, issue, type RequestFixture } from './fixtures';

export const APP_USER: RawUser = {
  accountId: 'acc-earshot',
  displayName: 'Earshot',
  accountType: 'app',
};

/**
 * Jira and JSM as the demo setup sees them: projects, organizations, customers and requests,
 * with every request written into the fakes as the REST replies Earshot reads back.
 */
export class FakeDemo implements DemoPort {
  projects = new Set<string>();
  /** Keys Jira reports in use by projects Earshot did not create here, or by ones in the trash. */
  taken = new Set<string>();
  /** Every project Earshot created, in order. */
  created: { key: string; name: string }[] = [];
  organizations = new Map<string, string>();
  sharedOrganizations = new Set<string>();
  customers = new Map<string, string>();
  deskCustomers = new Set<string>();
  members = new Map<string, Set<string>>();
  /** Every call by method name, in order. */
  calls: string[] = [];
  /** The next call to this method throws once, like a Jira refusal or a timeout. */
  failNext: keyof DemoPort | null = null;
  /** The next call to this method writes, then throws once, like a reply lost after Jira acted. */
  failAfter: keyof DemoPort | null = null;
  private names = new Map<string, string>();
  private ids = 0;
  private numbers = new Map<string, number>();

  constructor(
    private readonly world: { requests: Map<string, RequestFixture>; clock: { now: string } },
  ) {}

  private call(name: keyof DemoPort) {
    this.calls.push(name);
    // Every Jira call takes a moment.
    this.world.clock.now = new Date(Date.parse(this.world.clock.now) + 1000).toISOString();
    if (this.failNext === name) {
      this.failNext = null;
      throw new Error(`${name} failed`);
    }
  }

  private fixture(issueKey: string): RequestFixture {
    const found = this.world.requests.get(issueKey);
    if (!found) throw new Error(`no request ${issueKey}`);
    return found;
  }

  async keyTaken(key: string) {
    this.call('keyTaken');
    return this.projects.has(key) || this.taken.has(key);
  }

  async createProject(input: { key: string; name: string }) {
    this.call('createProject');
    this.projects.add(input.key);
    this.created.push({ key: input.key, name: input.name });
    if (this.failAfter === 'createProject') {
      this.failAfter = null;
      throw new Error('createProject reply lost');
    }
  }

  async desk(projectKey: string): Promise<DemoDesk> {
    this.call('desk');
    if (!this.projects.has(projectKey)) throw new Error('no desk');
    return { serviceDeskId: '7', requestTypeId: '31', organizationsField: 'customfield_10002' };
  }

  async organization(name: string) {
    this.call('organization');
    const existing = this.organizations.get(name);
    if (existing) return { id: existing, created: false };
    const id = String(100 + this.ids++);
    this.organizations.set(name, id);
    return { id, created: true };
  }

  async shareOrganization(_desk: string, organizationId: string) {
    this.call('shareOrganization');
    this.sharedOrganizations.add(organizationId);
  }

  async customer(email: string, displayName: string) {
    this.call('customer');
    const id = this.customers.get(email) ?? `acc-${email.split('@')[0]}`;
    this.customers.set(email, id);
    this.names.set(id, displayName);
    return id;
  }

  async addCustomers(_desk: string, accountIds: string[]) {
    this.call('addCustomers');
    for (const id of accountIds) this.deskCustomers.add(id);
  }

  async addToOrganization(organizationId: string, accountIds: string[]) {
    this.call('addToOrganization');
    const set = this.members.get(organizationId) ?? new Set<string>();
    for (const id of accountIds) set.add(id);
    this.members.set(organizationId, set);
  }

  private user(accountId: string): RawUser {
    return {
      accountId,
      displayName: this.names.get(accountId) ?? accountId,
      accountType: 'customer',
    };
  }

  async raise(input: NewDemoRequest) {
    this.call('raise');
    const project = this.created.at(-1)?.key ?? 'FERN';
    const n = (this.numbers.get(project) ?? 0) + 1;
    this.numbers.set(project, n);
    const issueKey = `${project}-${n}`;
    const issueId = String(20000 + n);
    this.world.requests.set(issueKey, {
      issue: {
        ...issue(issueKey, {
          summary: input.summary,
          reporter: this.user(input.onBehalfOf),
          creator: AGENT,
          created: this.world.clock.now,
          status: { name: 'Waiting for support', statusCategory: { key: 'new' } },
          customfield_10027: input.participants.map((p) => this.user(p)),
        }),
        id: issueId,
      },
      histories: [],
      comments: [],
      statuses: [],
    });
    return { issueKey, issueId };
  }

  async share(issueKey: string, field: string, organizationId: string) {
    this.call('share');
    const name = [...this.organizations].find(([, id]) => id === organizationId)?.[0] ?? '';
    this.fixture(issueKey).issue.fields[field] = [{ id: organizationId, name }];
  }

  async mark(issueKey: string, mark: DemoMark) {
    this.call('mark');
    const raw = this.fixture(issueKey);
    raw.issue = { ...raw.issue, properties: { [DEMO_PROPERTY_KEY]: mark } };
  }

  async comment(issueKey: string, text: string, kind: DemoCommentKind) {
    this.call('comment');
    this.ids += 1;
    this.fixture(issueKey).comments.push(
      comment(String(70000 + this.ids), text, {
        author: kind === 'app-internal' ? APP_USER : AGENT,
        isPublic: kind === 'public',
        created: this.world.clock.now,
      }),
    );
  }

  async resolve(issueKey: string) {
    this.call('resolve');
    const fields = this.fixture(issueKey).issue.fields;
    fields.status = { name: 'Resolved', statusCategory: { key: 'done' } };
    fields.resolutiondate = this.world.clock.now;
  }

  async deleteProject(key: string) {
    this.call('deleteProject');
    this.projects.delete(key);
    for (const issueKey of [...this.world.requests.keys()]) {
      if (issueKey.startsWith(`${key}-`)) this.world.requests.delete(issueKey);
    }
  }

  async deleteOrganization(id: string) {
    this.call('deleteOrganization');
    for (const [name, value] of this.organizations)
      if (value === id) this.organizations.delete(name);
  }
}
