import type { Route } from '@forge/api';
import { describe, expect, it } from 'vitest';
import type { JiraAs, Reply } from '../../src/infra/jira';
import { ForgePoster, ForgeProperty, ForgeRequests, ForgeSearch } from '../../src/infra/jira-ports';
import type { Identity } from '../../src/ports';
import { comment, issue, makeFakes } from '../fakes';

type Handler = (path: string, init: { method?: string; body?: unknown }) => Reply;

function fakeJira(handler: Handler) {
  const calls: { identity: Identity; path: string; method: string; body?: unknown }[] = [];
  const jiraAs: JiraAs = (identity) => ({
    request: async (path: Route, init = {}) => {
      calls.push({ identity, path: path.value, method: init.method ?? 'GET', body: init.body });
      return handler(path.value, init);
    },
  });
  return { calls, jiraAs };
}

const okReply = (body: unknown): Reply => ({ status: 200, body });

describe('ForgeRequests', () => {
  const routes: Handler = (path) => {
    if (path.startsWith('/rest/api/3/issue/HR-1?')) return okReply(issue('HR-1'));
    if (path.startsWith('/rest/servicedeskapi/request/HR-1/status'))
      return okReply({ values: [], isLastPage: true });
    if (path.startsWith('/rest/api/3/issue/HR-1/changelog'))
      return okReply({ values: [], isLast: true });
    if (path.startsWith('/rest/api/3/issue/HR-1/comment'))
      return okReply({ comments: [comment('1', 'Hi Maria')], total: 1 });
    return { status: 404, body: null };
  };

  it('reads the issue, status history, changelog and comments as the given identity', async () => {
    const { calls, jiraAs } = fakeJira(routes);
    const snapshot = await new ForgeRequests(jiraAs, makeFakes().findings).load('HR-1', 'user');
    expect(snapshot?.comments.map((c) => c.text)).toEqual(['Hi Maria']);
    expect(new Set(calls.map((c) => c.identity))).toEqual(new Set(['user']));
  });

  it('asks for the demo mark with the issue, so demo ages are shown as simulated', async () => {
    const { calls, jiraAs } = fakeJira(routes);
    await new ForgeRequests(jiraAs, makeFakes().findings).load('HR-1', 'app');
    expect(calls[0]?.path).toBe(
      '/rest/api/3/issue/HR-1?fields=*all&expand=names&properties=earshot-demo',
    );
  });

  it('treats an issue servicedeskapi does not know as not a service request', async () => {
    const { jiraAs } = fakeJira((path) =>
      path.startsWith('/rest/api/3/issue/DEV-1?')
        ? okReply(issue('DEV-1'))
        : { status: 404, body: null },
    );
    expect(await new ForgeRequests(jiraAs, makeFakes().findings).load('DEV-1', 'app')).toBeNull();
  });

  it('refuses a malformed key without calling Jira', async () => {
    const { calls, jiraAs } = fakeJira(routes);
    expect(
      await new ForgeRequests(jiraAs, makeFakes().findings).load('../admin', 'app'),
    ).toBeNull();
    expect(calls).toEqual([]);
  });

  it('pages through long comment lists and stops at five pages', async () => {
    let page = 0;
    const { calls, jiraAs } = fakeJira((path) => {
      if (path.startsWith('/rest/api/3/issue/HR-1/comment')) {
        page += 1;
        return okReply({ comments: [comment(String(page), `note ${page}`)], total: 999 });
      }
      return routes(path, {});
    });
    const snapshot = await new ForgeRequests(jiraAs, makeFakes().findings).load('HR-1', 'app');
    expect(snapshot?.comments).toHaveLength(5);
    expect(calls.filter((c) => c.path.includes('/comment')).map((c) => c.path)[1]).toContain(
      'startAt=1',
    );
  });
});

describe('ForgePoster', () => {
  it('posts a public reply through servicedeskapi as the user', async () => {
    const { calls, jiraAs } = fakeJira(() => okReply({ id: 4242 }));
    expect(await new ForgePoster(jiraAs).postPublic('HR-1', 'Hi Maria')).toBe('4242');
    expect(calls[0]).toEqual({
      identity: 'user',
      path: '/rest/servicedeskapi/request/HR-1/comment',
      method: 'POST',
      body: { body: 'Hi Maria', public: true },
    });
  });

  it('fails loudly when Jira refuses, so the finding stays open', async () => {
    const { jiraAs } = fakeJira(() => ({ status: 403, body: null }));
    await expect(new ForgePoster(jiraAs).postPublic('HR-1', 'Hi')).rejects.toThrow('HTTP 403');
  });
});

describe('ForgeSearch', () => {
  it('checks visibility as the user with a bulk fetch', async () => {
    const { calls, jiraAs } = fakeJira(() =>
      okReply({
        issues: [
          {
            key: 'HR-1',
            fields: { summary: 'Laptop', status: { statusCategory: { key: 'done' } } },
          },
        ],
      }),
    );
    const visible = await new ForgeSearch(jiraAs).visible(['HR-1', 'HR-2', 'bad key']);
    expect([...visible.values()]).toEqual([{ key: 'HR-1', summary: 'Laptop', done: true }]);
    expect(calls[0]).toMatchObject({
      identity: 'user',
      body: { issueIdsOrKeys: ['HR-1', 'HR-2'] },
    });
  });

  it('runs a JQL search as the user for at most the limit', async () => {
    const { calls, jiraAs } = fakeJira(() =>
      okReply({ issues: [{ key: 'FERN-2' }, { key: 'FERN-1' }] }),
    );
    expect(await new ForgeSearch(jiraAs).recent('project = FERN', 10)).toEqual([
      'FERN-2',
      'FERN-1',
    ]);
    expect(calls).toEqual([
      {
        identity: 'user',
        path: '/rest/api/3/search/jql',
        method: 'POST',
        body: { jql: 'project = FERN', fields: ['key'], maxResults: 10 },
      },
    ]);
  });

  it('pages open requests with the next page token, up to the limit', async () => {
    let n = 0;
    const { calls, jiraAs } = fakeJira(() => {
      n += 1;
      return okReply({
        issues: [{ key: `HR-${n}` }, { key: `HR-${n + 100}` }],
        nextPageToken: `t${n}`,
      });
    });
    expect(await new ForgeSearch(jiraAs).openRequests(3)).toEqual(['HR-1', 'HR-101', 'HR-2']);
    expect(calls[1]?.body).toMatchObject({ nextPageToken: 't1' });
  });
});

describe('ForgeProperty', () => {
  it('logs a failed property write instead of throwing', async () => {
    const f = makeFakes();
    const { jiraAs } = fakeJira(() => ({ status: 500, body: null }));
    await new ForgeProperty(jiraAs, f.deps.log).set('HR-1', {
      unseen: 'true',
      silentOutside: 'false',
      openFindings: 1,
    });
    expect(f.logs).toEqual([
      {
        level: 'warn',
        message: 'issue property write failed',
        data: { issueKey: 'HR-1', status: 500 },
      },
    ]);
  });
});
