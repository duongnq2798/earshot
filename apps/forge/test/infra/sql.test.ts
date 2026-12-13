import { describe, expect, it } from 'vitest';
import type { FindingRow } from '../../src/domain/finding';
import {
  fromRow,
  MIGRATIONS,
  SqlCache,
  SqlFindingStore,
  type SqlRunner,
  SqlUsage,
  toParams,
} from '../../src/infra/sql';

const ROW: FindingRow = {
  id: 'u:1',
  issueKey: 'HR-1',
  projectKey: 'HR',
  kind: 'unseen_reply',
  commentId: '1',
  score: 70,
  verdict: 'likely',
  mode: 'hybrid',
  reasons: [{ code: 'greeting-customer', points: 30, text: 'Greets Maria' }],
  evidence: 'Hi Maria',
  authorKind: 'human',
  status: 'open',
  dismissReason: null,
  clearReason: null,
  actedBy: null,
  actedAt: null,
  resentCommentId: null,
  contentHash: 'abc',
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

const COLUMNS = [
  'id',
  'issue_key',
  'project_key',
  'kind',
  'comment_id',
  'score',
  'verdict',
  'mode',
  'reasons',
  'evidence_quote',
  'author_kind',
  'status',
  'dismiss_reason',
  'clear_reason',
  'acted_by',
  'acted_at',
  'resent_comment_id',
  'content_hash',
  'created_at',
  'updated_at',
];

/** Records statements and answers selects from a queue of canned rows. */
function recorder(answers: Record<string, unknown>[][] = []) {
  const calls: { statement: string; params: unknown[] }[] = [];
  const runner: SqlRunner = {
    rows: async (statement, params = []) => {
      calls.push({ statement, params });
      return answers.shift() ?? [];
    },
    run: async (statement, params = []) => {
      calls.push({ statement, params });
      return 3;
    },
  };
  return { calls, runner, ready: async () => undefined };
}

describe('migrations', () => {
  it('are append-only, uniquely named and avoid the reserved word usage', () => {
    const names = MIGRATIONS.map(([name]) => name);
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toBe('v001_create_finding');
    expect(MIGRATIONS.some(([, sql]) => /\busage\s*\(/i.test(sql))).toBe(false);
  });
});

describe('SqlFindingStore', () => {
  it('round-trips a row through the column order', () => {
    const asRow = Object.fromEntries(COLUMNS.map((c, i) => [c, toParams(ROW)[i]]));
    expect(fromRow(asRow)).toEqual(ROW);
  });

  it('reads broken reasons as an empty list instead of failing', () => {
    const asRow = Object.fromEntries(COLUMNS.map((c, i) => [c, toParams(ROW)[i]]));
    expect(fromRow({ ...asRow, reasons: 'not json' }).reasons).toEqual([]);
  });

  it('upserts with bound parameters only', async () => {
    const { calls, runner, ready } = recorder();
    await new SqlFindingStore(runner, ready).save({
      ...ROW,
      evidence: "Maria's laptop'); DROP TABLE finding; --",
    });
    expect(calls[0]?.statement).toMatch(/^INSERT INTO finding .* ON DUPLICATE KEY UPDATE/);
    expect(calls[0]?.statement).not.toContain('DROP');
    expect(calls[0]?.params).toHaveLength(20);
  });

  it('claims a row only from the expected status, in one statement', async () => {
    const { calls, runner, ready } = recorder();
    const store = new SqlFindingStore(runner, ready);
    expect(await store.claim('u:1', 'open', 'resent', '2026-12-13T00:00:00.000Z')).toBe(true);
    expect(calls[0]?.statement).toBe(
      'UPDATE finding SET status = ?, updated_at = ? WHERE id = ? AND status = ?',
    );
    expect(calls[0]?.params).toEqual(['resent', '2026-12-13T00:00:00.000Z', 'u:1', 'open']);
  });

  it('deletes the findings of one project with the key bound as a parameter', async () => {
    const { calls, runner, ready } = recorder();
    expect(await new SqlFindingStore(runner, ready).deleteProject('FERN')).toBe(3);
    expect(calls[0]).toEqual({
      statement: 'DELETE FROM finding WHERE project_key = ?',
      params: ['FERN'],
    });
  });

  it('queries open findings of a project with the window bound as a parameter', async () => {
    const { calls, runner, ready } = recorder([[]]);
    await new SqlFindingStore(runner, ready).openInProject('HR', '2026-11-10T00:00:00.000Z');
    expect(calls[0]?.params).toEqual(['HR', '2026-11-10T00:00:00.000Z']);
    expect(calls[0]?.statement).toContain("status = 'open'");
  });

  it('runs the schema check before every query', async () => {
    const { runner } = recorder([[]]);
    let checks = 0;
    const store = new SqlFindingStore(runner, async () => {
      checks += 1;
    });
    await store.get('u:1');
    await store.deleteOlderThan('2026-01-01');
    expect(checks).toBe(2);
  });
});

describe('SqlCache and SqlUsage', () => {
  it('tells "not cached" apart from "cached as unusable"', async () => {
    const { runner, ready } = recorder([
      [],
      [{ result: null }],
      [{ result: '{"verdict":"customer","quote":"Hi"}' }],
    ]);
    const cache = new SqlCache(runner, ready);
    expect(await cache.get('h')).toBeUndefined();
    expect(await cache.get('h')).toBeNull();
    expect(await cache.get('h')).toEqual({ verdict: 'customer', quote: 'Hi' });
  });

  it('deletes cached answers written before the cutoff, with the cutoff as a parameter', async () => {
    const { calls, runner, ready } = recorder([[]]);
    await new SqlCache(runner, ready).deleteOlderThan('2026-06-16T00:00:00.000Z');
    expect(calls[0]?.statement).toBe('DELETE FROM llm_cache WHERE created_at < ?');
    expect(calls[0]?.params).toEqual(['2026-06-16T00:00:00.000Z']);
  });

  it('counts calls per day, starting at zero', async () => {
    const { calls, runner, ready } = recorder([[], [{ llm_calls: 4 }]]);
    const usage = new SqlUsage(runner, ready);
    expect(await usage.count('2026-12-10')).toBe(0);
    expect(await usage.count('2026-12-10')).toBe(4);
    await usage.increment('2026-12-10');
    expect(calls[2]?.statement).toContain('llm_calls = llm_calls + 1');
  });
});
