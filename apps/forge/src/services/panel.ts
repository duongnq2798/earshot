import {
  type AuthorKind,
  buildCustomerTimeline,
  type CustomerTimeline,
  firstName,
  type Reason,
  type Removal,
  sanitizeForCustomer,
} from '@earshot/engine';
import {
  DISMISS_REASONS,
  type DismissReason,
  type FindingRow,
  unseenId,
  withStatus,
} from '../domain/finding';
import type { RequestSnapshot } from '../domain/jsm-map';
import { DAY_MS, RECONCILE_DAYS } from '../keys';
import type { Deps } from '../ports';
import { ALREADY_POSTED, NOT_OPEN, NOT_VISIBLE, UserError } from './errors';
import { saveAndSync } from './findings';
import { assessNote } from './notes';
import { refreshSilent } from './silent';

export const REPLY_MAX = 32_000;

export interface PanelContext {
  issueKey: string;
  accountId: string;
}

export interface FindingView {
  id: string;
  kind: FindingRow['kind'];
  commentId: string | null;
  evidence: string;
  reasons: Reason[];
  verdict: FindingRow['verdict'];
  mode: FindingRow['mode'];
  authorKind: AuthorKind | null;
  createdAt: string;
}

export type PanelState =
  | { kind: 'not-a-request' }
  | {
      kind: 'ready';
      issueKey: string;
      reporterFirstName: string;
      unseen: FindingView[];
      silent: FindingView | null;
      timeline: CustomerTimeline;
      /** Demo data: the ages on this request are simulated (spec §13). */
      demo: boolean;
    };

const view = (row: FindingRow): FindingView => ({
  id: row.id,
  kind: row.kind,
  commentId: row.commentId,
  evidence: row.evidence,
  reasons: row.reasons,
  verdict: row.verdict,
  mode: row.mode,
  authorKind: row.authorKind,
  createdAt: row.createdAt,
});

/**
 * Jira is the source of truth: catch up on anything a late or missed trigger left behind. The
 * snapshot is the viewer's, so a comment missing from it may only be hidden from them: deletions
 * are left to the comment-deleted trigger.
 */
async function reconcile(snapshot: RequestSnapshot, deps: Deps): Promise<void> {
  const since = Date.parse(deps.clock.now()) - RECONCILE_DAYS * DAY_MS;
  const rows = new Map((await deps.findings.forIssue(snapshot.issueKey)).map((r) => [r.id, r]));
  for (const note of snapshot.comments) {
    const row = rows.get(unseenId(note.id));
    const fresh =
      !row && !note.isPublic && note.actor.side === 'support' && Date.parse(note.created) >= since;
    if (fresh || (row?.status === 'open' && note.isPublic)) {
      await assessNote(snapshot, note.id, deps, 'skip');
    }
  }
  await refreshSilent(snapshot, deps);
}

async function visibleSnapshot(issueKey: string, deps: Deps): Promise<RequestSnapshot> {
  const snapshot = await deps.requests.load(issueKey, 'user');
  if (!snapshot) throw new UserError(NOT_VISIBLE);
  return snapshot;
}

async function openFinding(
  snapshot: RequestSnapshot,
  findingId: string,
  deps: Deps,
): Promise<FindingRow> {
  const row = await deps.findings.get(findingId);
  if (!row || row.issueKey !== snapshot.issueKey) throw new UserError(NOT_OPEN);
  return row;
}

export async function getPanel(ctx: PanelContext, deps: Deps): Promise<PanelState> {
  const snapshot = await deps.requests.load(ctx.issueKey, 'user');
  if (!snapshot) return { kind: 'not-a-request' };
  await reconcile(snapshot, deps);
  const settings = await deps.settings.project(snapshot.projectKey);
  const open = (await deps.findings.forIssue(snapshot.issueKey)).filter((r) => r.status === 'open');
  const silent = open.find((r) => r.kind === 'silent_outside');
  return {
    kind: 'ready',
    issueKey: snapshot.issueKey,
    reporterFirstName: firstName(snapshot.people.reporter.displayName) || 'The customer',
    unseen: open
      .filter((r) => r.kind === 'unseen_reply')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(view),
    silent: silent ? view(silent) : null,
    timeline: buildCustomerTimeline(snapshot.events, snapshot.people, settings.notifications),
    demo: snapshot.demo !== null,
  };
}

/** The note as a reply: colleague mentions, internal links and team-only lines removed. */
export async function preview(
  ctx: PanelContext,
  findingId: string,
  deps: Deps,
): Promise<{ text: string; removed: Removal[] }> {
  const snapshot = await visibleSnapshot(ctx.issueKey, deps);
  const row = await openFinding(snapshot, findingId, deps);
  const note = snapshot.comments.find((c) => c.id === row.commentId);
  if (row.kind === 'unseen_reply' && row.status === 'resent') throw new UserError(ALREADY_POSTED);
  if (row.kind !== 'unseen_reply' || row.status !== 'open' || !note) throw new UserError(NOT_OPEN);
  return sanitizeForCustomer(note.text, snapshot.supportNames);
}

/** Posts the reply as the agent; the original note is kept and the finding becomes resent. */
export async function repost(
  ctx: PanelContext,
  findingId: string,
  text: string,
  deps: Deps,
): Promise<{ commentId: string; already: boolean }> {
  const body = text.trim();
  if (body === '') throw new UserError('Write the reply before posting it.');
  if (body.length > REPLY_MAX) throw new UserError('The reply is too long for one comment.');
  const snapshot = await visibleSnapshot(ctx.issueKey, deps);
  const row = await openFinding(snapshot, findingId, deps);
  if (row.kind !== 'unseen_reply') throw new UserError(NOT_OPEN);
  if (row.status === 'resent') return { commentId: row.resentCommentId ?? '', already: true };
  if (row.status !== 'open') throw new UserError(NOT_OPEN);
  // Claim the warning before posting, so two presses at the same moment post once.
  if (!(await deps.findings.claim(row.id, 'open', 'resent', deps.clock.now()))) {
    const now = await deps.findings.get(row.id);
    if (now?.status === 'resent') return { commentId: now.resentCommentId ?? '', already: true };
    throw new UserError(NOT_OPEN);
  }
  let commentId: string;
  try {
    commentId = await deps.poster.postPublic(snapshot.issueKey, body);
  } catch (error) {
    await deps.findings.save(row);
    throw error;
  }
  await saveAndSync(
    withStatus(
      row,
      { status: 'resent', actedBy: ctx.accountId, resentCommentId: commentId },
      deps.clock.now(),
    ),
    snapshot.issueId,
    deps,
  );
  return { commentId, already: false };
}

/** "Not for the customer" (or "Not silent"): needs a reason, kept for the team lead and tuning. */
export async function dismiss(
  ctx: PanelContext,
  findingId: string,
  reason: string,
  deps: Deps,
): Promise<void> {
  if (!(DISMISS_REASONS as readonly string[]).includes(reason)) {
    throw new UserError('Choose why this is not for the customer.');
  }
  const snapshot = await visibleSnapshot(ctx.issueKey, deps);
  const row = await openFinding(snapshot, findingId, deps);
  if (row.status !== 'open') throw new UserError(NOT_OPEN);
  await saveAndSync(
    withStatus(
      row,
      { status: 'dismissed', dismissReason: reason as DismissReason, actedBy: ctx.accountId },
      deps.clock.now(),
    ),
    snapshot.issueId,
    deps,
  );
}
