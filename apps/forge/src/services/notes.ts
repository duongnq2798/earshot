import { type Decision, decide, RESOLVE_WINDOW_MINUTES, scoreNote } from '@earshot/engine';
import {
  type ClearReason,
  type FindingRow,
  unseenFinding,
  unseenId,
  withStatus,
} from '../domain/finding';
import { contentHash } from '../domain/hash';
import { type NoteRecord, noteInputFor, type RequestSnapshot } from '../domain/jsm-map';
import type { Deps } from '../ports';
import { noteRulesOnly, saveAndSync } from './findings';
import { refreshSilent } from './silent';

export type NoteOutcome =
  | 'not-a-request'
  | 'not-found'
  | 'public'
  | 'customer'
  | 'unchanged'
  | 'dropped'
  | 'queued'
  | 'skipped'
  | 'finding'
  | 'cleared';

/** 'queue': borderline notes go to the language model queue; 'skip': leave them for the trigger. */
export type LlmPolicy = 'queue' | 'skip';

async function clear(
  previous: FindingRow | null,
  reason: ClearReason,
  snapshot: RequestSnapshot,
  deps: Deps,
  otherwise: NoteOutcome,
): Promise<NoteOutcome> {
  if (previous?.status !== 'open') return otherwise;
  await saveAndSync(
    withStatus(previous, { status: 'cleared', clearReason: reason }, deps.clock.now()),
    snapshot.issueId,
    deps,
  );
  return 'cleared';
}

/** Saves a finding for the note, or clears an open one the new decision no longer supports. */
export async function applyDecision(
  snapshot: RequestSnapshot,
  note: NoteRecord,
  decision: Decision,
  hash: string,
  previous: FindingRow | null,
  deps: Deps,
): Promise<NoteOutcome> {
  if (!decision.finding) return clear(previous, 'rescored', snapshot, deps, 'dropped');
  const row = unseenFinding({
    issueKey: snapshot.issueKey,
    commentId: note.id,
    decision,
    authorKind: note.actor.kind,
    contentHash: hash,
    now: deps.clock.now(),
    previous,
  });
  await saveAndSync(row, snapshot.issueId, deps);
  return 'finding';
}

/** Scores one comment of the request and records the result (spec §7.3, hero flow). */
export async function assessNote(
  snapshot: RequestSnapshot,
  commentId: string,
  deps: Deps,
  llm: LlmPolicy = 'queue',
): Promise<NoteOutcome> {
  const previous = await deps.findings.get(unseenId(commentId));
  const note = snapshot.comments.find((c) => c.id === commentId);
  if (!note) return clear(previous, 'deleted', snapshot, deps, 'not-found');
  if (note.isPublic) return clear(previous, 'made_public', snapshot, deps, 'public');
  if (note.actor.side === 'customer') return 'customer';
  // The customer already has this reply: an edit to the internal note must not ask for a second one.
  if (previous?.status === 'resent') return 'unchanged';
  const hash = contentHash(note.text);
  if (previous && previous.status !== 'open' && previous.contentHash === hash) return 'unchanged';
  const rule = scoreNote(noteInputFor(snapshot, note));
  if (rule.route !== 'llm') {
    return applyDecision(
      snapshot,
      note,
      decide(rule, { status: 'not-needed' }),
      hash,
      previous,
      deps,
    );
  }
  const global = await deps.settings.global();
  if (!global.llmEnabled) {
    await noteRulesOnly('off', deps);
    const decision = decide(rule, { status: 'unavailable', why: 'off' });
    return applyDecision(snapshot, note, decision, hash, previous, deps);
  }
  if (llm === 'skip') return 'skipped';
  await deps.queue.pushConfirm({ issueKey: snapshot.issueKey, commentId });
  return 'queued';
}

/** Trigger: a comment was created (or, if Jira sends it, edited). */
export async function onComment(
  input: { issueKey: string; commentId: string },
  deps: Deps,
): Promise<NoteOutcome> {
  const snapshot = await deps.requests.load(input.issueKey, 'app');
  if (!snapshot) return 'not-a-request';
  const outcome = await assessNote(snapshot, input.commentId, deps);
  await refreshSilent(snapshot, deps);
  return outcome;
}

/** Trigger: a comment was deleted. The event may lack the issue; the finding knows it. */
export async function onCommentRemoved(
  input: { issueKey: string | null; commentId: string },
  deps: Deps,
): Promise<NoteOutcome> {
  const previous = await deps.findings.get(unseenId(input.commentId));
  const issueKey = input.issueKey ?? previous?.issueKey ?? null;
  if (issueKey === null) return 'not-found';
  return onComment({ issueKey, commentId: input.commentId }, deps);
}

/**
 * Trigger: the request's status or resolution changed. Notes posted shortly before a resolution
 * earn the "resolved within 10 minutes" signal, so they are scored again.
 */
export async function onResolved(issueKey: string, deps: Deps): Promise<number> {
  const snapshot = await deps.requests.load(issueKey, 'app');
  if (!snapshot) return 0;
  let rescored = 0;
  if (snapshot.done && snapshot.resolvedAt !== null) {
    const resolvedAt = Date.parse(snapshot.resolvedAt);
    for (const note of snapshot.comments) {
      const age = resolvedAt - Date.parse(note.created);
      if (note.isPublic || age < 0 || age > RESOLVE_WINDOW_MINUTES * 60_000) continue;
      await assessNote(snapshot, note.id, deps);
      rescored += 1;
    }
  }
  await refreshSilent(snapshot, deps);
  return rescored;
}
