import {
  buildConfirmRequest,
  decide,
  type LlmOutcome,
  type NoteInput,
  parseConfirmReply,
  scoreNote,
} from '@earshot/engine';
import { unseenId } from '../domain/finding';
import { contentHash } from '../domain/hash';
import { noteInputFor } from '../domain/jsm-map';
import type { ConfirmJob, Deps } from '../ports';
import { errorName } from './errors';
import { noteRulesOnly } from './findings';
import { applyDecision, assessNote, type NoteOutcome } from './notes';

/** Asks the language model about a borderline note, through the cache and the daily cap. */
export async function askModel(input: NoteInput, hash: string, deps: Deps): Promise<LlmOutcome> {
  const cached = await deps.cache.get(hash);
  if (cached !== undefined) {
    return cached ? { status: 'ok', answer: cached } : { status: 'unavailable', why: 'invalid' };
  }
  const global = await deps.settings.global();
  if (!global.llmEnabled) {
    await noteRulesOnly('off', deps);
    return { status: 'unavailable', why: 'off' };
  }
  const day = deps.clock.now().slice(0, 10);
  if ((await deps.usage.count(day)) >= global.dailyCap) {
    await noteRulesOnly('cap', deps);
    return { status: 'unavailable', why: 'cap' };
  }
  await deps.usage.increment(day);
  let reply: string;
  try {
    reply = await deps.llm.complete(buildConfirmRequest(input));
  } catch (error) {
    deps.log.warn('language model call failed', { error: errorName(error) });
    await noteRulesOnly('error', deps);
    return { status: 'unavailable', why: 'error' };
  }
  const answer = parseConfirmReply(reply, input.text);
  await deps.cache.set(hash, answer, deps.clock.now());
  if (!answer) {
    await noteRulesOnly('invalid', deps);
    return { status: 'unavailable', why: 'invalid' };
  }
  return { status: 'ok', answer };
}

/** Queue consumer: re-reads the note (it may have changed), then confirms it with the model. */
export async function confirmNote(job: ConfirmJob, deps: Deps): Promise<NoteOutcome> {
  const snapshot = await deps.requests.load(job.issueKey, 'app');
  if (!snapshot) return 'not-a-request';
  const note = snapshot.comments.find((c) => c.id === job.commentId);
  if (!note || note.isPublic || note.actor.side === 'customer') {
    return assessNote(snapshot, job.commentId, deps, 'skip');
  }
  const previous = await deps.findings.get(unseenId(note.id));
  const hash = contentHash(note.text);
  if (previous && previous.status !== 'open' && previous.contentHash === hash) return 'unchanged';
  const input = noteInputFor(snapshot, note);
  const rule = scoreNote(input);
  const outcome: LlmOutcome =
    rule.route === 'llm' ? await askModel(input, hash, deps) : { status: 'not-needed' };
  return applyDecision(snapshot, note, decide(rule, outcome), hash, previous, deps);
}
