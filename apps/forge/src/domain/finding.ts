import type { AuthorKind, Decision, Reason, SilentResult } from '@earshot/engine';

export type FindingKind = 'unseen_reply' | 'silent_outside';
export type FindingStatus = 'open' | 'resent' | 'dismissed' | 'cleared';
export const DISMISS_REASONS = ['to_colleague', 'quotes_customer', 'other'] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];
export type ClearReason = 'made_public' | 'deleted' | 'rescored' | 'not_silent';

/** One row of the `finding` table (spec §9.1, plus project_key, clear_reason, resent_comment_id). */
export interface FindingRow {
  id: string;
  issueKey: string;
  projectKey: string;
  kind: FindingKind;
  commentId: string | null;
  score: number;
  verdict: 'likely' | 'possible' | null;
  mode: 'hybrid' | 'rules-only';
  reasons: Reason[];
  /** The evidence quote only, never the whole comment (spec §7.4). */
  evidence: string;
  authorKind: AuthorKind | null;
  status: FindingStatus;
  dismissReason: DismissReason | null;
  clearReason: ClearReason | null;
  actedBy: string | null;
  actedAt: string | null;
  resentCommentId: string | null;
  /** unseen_reply: sha256 of the rules version and the note; silent_outside: the waiting-since time. */
  contentHash: string | null;
  createdAt: string;
  updatedAt: string;
}

export const unseenId = (commentId: string) => `u:${commentId}`;
export const silentId = (issueKey: string) => `s:${issueKey}`;
export const projectOf = (issueKey: string) => issueKey.slice(0, issueKey.lastIndexOf('-'));

export function unseenFinding(input: {
  issueKey: string;
  commentId: string;
  decision: Decision;
  authorKind: AuthorKind;
  contentHash: string;
  now: string;
  previous: FindingRow | null;
}): FindingRow {
  const { decision, previous } = input;
  return {
    id: unseenId(input.commentId),
    issueKey: input.issueKey,
    projectKey: projectOf(input.issueKey),
    kind: 'unseen_reply',
    commentId: input.commentId,
    score: decision.score,
    verdict: decision.verdict,
    mode: decision.mode,
    reasons: decision.reasons,
    evidence: decision.evidence,
    authorKind: input.authorKind,
    status: 'open',
    dismissReason: null,
    clearReason: null,
    actedBy: null,
    actedAt: null,
    resentCommentId: null,
    contentHash: input.contentHash,
    createdAt: previous?.createdAt ?? input.now,
    updatedAt: input.now,
  };
}

export function silentFinding(input: {
  issueKey: string;
  result: SilentResult;
  now: string;
  previous: FindingRow | null;
}): FindingRow {
  const { result, previous } = input;
  const same = previous?.status === 'open' && previous.contentHash === result.since;
  return {
    id: silentId(input.issueKey),
    issueKey: input.issueKey,
    projectKey: projectOf(input.issueKey),
    kind: 'silent_outside',
    commentId: null,
    score: 0,
    verdict: null,
    mode: 'hybrid',
    reasons: [{ code: 'silent-outside', points: 0, text: result.text }],
    evidence: result.text,
    authorKind: null,
    status: 'open',
    dismissReason: null,
    clearReason: null,
    actedBy: null,
    actedAt: null,
    resentCommentId: null,
    contentHash: result.since,
    createdAt: same && previous ? previous.createdAt : input.now,
    updatedAt: input.now,
  };
}

export function withStatus(
  row: FindingRow,
  change: {
    status: FindingStatus;
    dismissReason?: DismissReason;
    clearReason?: ClearReason;
    actedBy?: string;
    resentCommentId?: string;
  },
  now: string,
): FindingRow {
  return {
    ...row,
    status: change.status,
    dismissReason: change.dismissReason ?? row.dismissReason,
    clearReason: change.clearReason ?? row.clearReason,
    actedBy: change.actedBy ?? row.actedBy,
    actedAt: change.actedBy ? now : row.actedAt,
    resentCommentId: change.resentCommentId ?? row.resentCommentId,
    updatedAt: now,
  };
}

/** Indexed issue property. Entity properties index strings and numbers, not booleans. */
export interface EarshotProperty {
  unseen: 'true' | 'false';
  silentOutside: 'true' | 'false';
  openFindings: number;
}

export function toProperty(rows: FindingRow[]): EarshotProperty {
  const open = rows.filter((r) => r.status === 'open');
  const flag = (kind: FindingKind) => (open.some((r) => r.kind === kind) ? 'true' : 'false');
  return {
    unseen: flag('unseen_reply'),
    silentOutside: flag('silent_outside'),
    openFindings: open.length,
  };
}
