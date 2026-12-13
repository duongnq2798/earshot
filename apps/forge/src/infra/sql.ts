import type { LlmAnswer } from '@earshot/engine';
import { RULES_VERSION } from '@earshot/engine';
import type { FindingRow } from '../domain/finding';
import type { CachePort, FindingStore, UsagePort } from '../ports';

export interface SqlRunner {
  rows(statement: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
  /** Returns the number of affected rows. */
  run(statement: string, params?: unknown[]): Promise<number>;
}

/** Append only: never edit a migration that has been deployed. Times are ISO text. */
export const MIGRATIONS: readonly (readonly [string, string])[] = [
  [
    'v001_create_finding',
    `CREATE TABLE IF NOT EXISTS finding (
      id VARCHAR(80) NOT NULL PRIMARY KEY,
      issue_key VARCHAR(40) NOT NULL,
      project_key VARCHAR(20) NOT NULL,
      kind VARCHAR(20) NOT NULL,
      comment_id VARCHAR(40) NULL,
      score INT NOT NULL,
      verdict VARCHAR(10) NULL,
      mode VARCHAR(12) NOT NULL,
      reasons TEXT NOT NULL,
      evidence_quote TEXT NOT NULL,
      author_kind VARCHAR(12) NULL,
      status VARCHAR(12) NOT NULL,
      dismiss_reason VARCHAR(20) NULL,
      clear_reason VARCHAR(20) NULL,
      acted_by VARCHAR(128) NULL,
      acted_at VARCHAR(30) NULL,
      resent_comment_id VARCHAR(40) NULL,
      content_hash VARCHAR(64) NULL,
      created_at VARCHAR(30) NOT NULL,
      updated_at VARCHAR(30) NOT NULL
    )`,
  ],
  ['v002_index_finding_issue', 'CREATE INDEX idx_finding_issue ON finding (issue_key)'],
  [
    'v003_index_finding_project',
    'CREATE INDEX idx_finding_project ON finding (project_key, status, created_at)',
  ],
  [
    'v004_create_llm_cache',
    `CREATE TABLE IF NOT EXISTS llm_cache (
      content_hash VARCHAR(64) NOT NULL PRIMARY KEY,
      rules_version VARCHAR(20) NOT NULL,
      result TEXT NULL,
      created_at VARCHAR(30) NOT NULL
    )`,
  ],
  [
    'v005_create_usage_day',
    `CREATE TABLE IF NOT EXISTS usage_day (
      day VARCHAR(10) NOT NULL PRIMARY KEY,
      llm_calls INT NOT NULL
    )`,
  ],
];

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
] as const;

const SELECT = `SELECT ${COLUMNS.join(', ')} FROM finding`;

export function toParams(row: FindingRow): unknown[] {
  return [
    row.id,
    row.issueKey,
    row.projectKey,
    row.kind,
    row.commentId,
    row.score,
    row.verdict,
    row.mode,
    JSON.stringify(row.reasons),
    row.evidence,
    row.authorKind,
    row.status,
    row.dismissReason,
    row.clearReason,
    row.actedBy,
    row.actedAt,
    row.resentCommentId,
    row.contentHash,
    row.createdAt,
    row.updatedAt,
  ];
}

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));

function reasonsOf(value: unknown): FindingRow['reasons'] {
  try {
    const parsed: unknown = JSON.parse(String(value));
    return Array.isArray(parsed) ? (parsed as FindingRow['reasons']) : [];
  } catch {
    return [];
  }
}

export function fromRow(row: Record<string, unknown>): FindingRow {
  return {
    id: String(row.id),
    issueKey: String(row.issue_key),
    projectKey: String(row.project_key),
    kind: row.kind as FindingRow['kind'],
    commentId: text(row.comment_id),
    score: Number(row.score),
    verdict: text(row.verdict) as FindingRow['verdict'],
    mode: row.mode as FindingRow['mode'],
    reasons: reasonsOf(row.reasons),
    evidence: String(row.evidence_quote ?? ''),
    authorKind: text(row.author_kind) as FindingRow['authorKind'],
    status: row.status as FindingRow['status'],
    dismissReason: text(row.dismiss_reason) as FindingRow['dismissReason'],
    clearReason: text(row.clear_reason) as FindingRow['clearReason'],
    actedBy: text(row.acted_by),
    actedAt: text(row.acted_at),
    resentCommentId: text(row.resent_comment_id),
    contentHash: text(row.content_hash),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

type Ready = () => Promise<void>;

export class SqlFindingStore implements FindingStore {
  constructor(
    private readonly sql: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async get(id: string): Promise<FindingRow | null> {
    await this.ready();
    const [row] = await this.sql.rows(`${SELECT} WHERE id = ?`, [id]);
    return row ? fromRow(row) : null;
  }

  async forIssue(issueKey: string): Promise<FindingRow[]> {
    await this.ready();
    return (await this.sql.rows(`${SELECT} WHERE issue_key = ?`, [issueKey])).map(fromRow);
  }

  async openInProject(projectKey: string, sinceIso: string): Promise<FindingRow[]> {
    await this.ready();
    const rows = await this.sql.rows(
      `${SELECT} WHERE project_key = ? AND status = 'open' AND (kind = 'silent_outside' OR created_at >= ?) ORDER BY created_at DESC LIMIT 500`,
      [projectKey, sinceIso],
    );
    return rows.map(fromRow);
  }

  async madePublicComments(issueKey: string): Promise<Set<string>> {
    await this.ready();
    const rows = await this.sql.rows(
      `SELECT comment_id FROM finding WHERE issue_key = ? AND clear_reason = 'made_public'`,
      [issueKey],
    );
    return new Set(rows.map((r) => String(r.comment_id)));
  }

  async save(row: FindingRow): Promise<void> {
    await this.ready();
    const updates = COLUMNS.filter((c) => c !== 'id')
      .map((c) => `${c} = VALUES(${c})`)
      .join(', ');
    await this.sql.run(
      `INSERT INTO finding (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${updates}`,
      toParams(row),
    );
  }

  async claim(id: string, from: string, to: string, nowIso: string): Promise<boolean> {
    await this.ready();
    const moved = await this.sql.run(
      'UPDATE finding SET status = ?, updated_at = ? WHERE id = ? AND status = ?',
      [to, nowIso, id, from],
    );
    return moved > 0;
  }

  async deleteOlderThan(iso: string): Promise<number> {
    await this.ready();
    return this.sql.run('DELETE FROM finding WHERE created_at < ?', [iso]);
  }

  async deleteProject(projectKey: string): Promise<number> {
    await this.ready();
    return this.sql.run('DELETE FROM finding WHERE project_key = ?', [projectKey]);
  }
}

function answerOf(value: unknown): LlmAnswer | null {
  try {
    const parsed = JSON.parse(String(value)) as Partial<LlmAnswer>;
    const verdicts = ['customer', 'colleague', 'unsure'];
    return typeof parsed.quote === 'string' && verdicts.includes(String(parsed.verdict))
      ? { verdict: parsed.verdict as LlmAnswer['verdict'], quote: parsed.quote }
      : null;
  } catch {
    return null;
  }
}

export class SqlCache implements CachePort {
  constructor(
    private readonly sql: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async get(hash: string): Promise<LlmAnswer | null | undefined> {
    await this.ready();
    const [row] = await this.sql.rows('SELECT result FROM llm_cache WHERE content_hash = ?', [
      hash,
    ]);
    if (!row) return undefined;
    return row.result === null || row.result === undefined ? null : answerOf(row.result);
  }

  async set(hash: string, answer: LlmAnswer | null, now: string): Promise<void> {
    await this.ready();
    await this.sql.run(
      'INSERT INTO llm_cache (content_hash, rules_version, result, created_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE result = VALUES(result), created_at = VALUES(created_at)',
      [hash, RULES_VERSION, answer ? JSON.stringify(answer) : null, now],
    );
  }

  async deleteOlderThan(iso: string): Promise<number> {
    await this.ready();
    return this.sql.run('DELETE FROM llm_cache WHERE created_at < ?', [iso]);
  }
}

export class SqlUsage implements UsagePort {
  constructor(
    private readonly sql: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async count(day: string): Promise<number> {
    await this.ready();
    const [row] = await this.sql.rows('SELECT llm_calls FROM usage_day WHERE day = ?', [day]);
    return row ? Number(row.llm_calls) : 0;
  }

  async increment(day: string): Promise<void> {
    await this.ready();
    await this.sql.run(
      'INSERT INTO usage_day (day, llm_calls) VALUES (?, 1) ON DUPLICATE KEY UPDATE llm_calls = llm_calls + 1',
      [day],
    );
  }
}
