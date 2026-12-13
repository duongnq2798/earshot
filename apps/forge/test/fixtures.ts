import type { RawComment, RawHistory, RawIssue, RawStatus, RawUser } from '../src/domain/jsm-map';

/** Jira and JSM REST replies as the development site returns them, trimmed to what Earshot reads. */
export const NOW = '2026-12-10T12:00:00.000Z';

export const AGENT: RawUser = {
  accountId: 'acc-agent',
  displayName: 'Sam Agent',
  accountType: 'atlassian',
};
export const COLLEAGUE: RawUser = {
  accountId: 'acc-col',
  displayName: 'Priya Shah',
  accountType: 'atlassian',
};
export const CUSTOMER: RawUser = {
  accountId: 'acc-cust',
  displayName: 'Maria Lopez',
  accountType: 'customer',
};
export const AUTOMATION: RawUser = {
  accountId: 'acc-auto',
  displayName: 'Automation for Jira',
  accountType: 'app',
};

const doc = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

export function comment(
  id: string,
  text: string,
  options: { author?: RawUser; isPublic?: boolean; created?: string; updated?: string } = {},
): RawComment {
  const created = options.created ?? '2026-12-09T09:00:00.000+0000';
  return {
    id,
    author: options.author ?? AGENT,
    body: doc(text),
    created,
    updated: options.updated ?? created,
    jsdPublic: options.isPublic ?? false,
  };
}

export function issue(key = 'HR-1', fields: Record<string, unknown> = {}): RawIssue {
  return {
    id: '10001',
    key,
    names: {
      customfield_10027: 'Request participants',
      customfield_10002: 'Organizations',
      customfield_10010: 'Request Type',
    },
    fields: {
      summary: 'Laptop will not start',
      project: { key: key.slice(0, key.lastIndexOf('-')) },
      reporter: CUSTOMER,
      creator: CUSTOMER,
      assignee: AGENT,
      created: '2026-11-30T09:00:00.000+0000',
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      resolutiondate: null,
      customfield_10027: [],
      customfield_10002: [],
      ...fields,
    },
  };
}

export interface RequestFixture {
  issue: RawIssue;
  histories: RawHistory[];
  comments: RawComment[];
  statuses: RawStatus[];
}

export const fixture = (overrides: Partial<RequestFixture> = {}): RequestFixture => ({
  issue: issue(),
  histories: [],
  comments: [],
  statuses: [],
  ...overrides,
});
