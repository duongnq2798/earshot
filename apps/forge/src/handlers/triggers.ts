import { z } from 'zod';
import { ISSUE_KEY_RE } from '../domain/jsm-map';
import type { ConfirmJob, Deps } from '../ports';
import { confirmNote } from '../services/confirm';
import { dailySweep } from '../services/daily';
import { errorName } from '../services/errors';
import { onComment, onCommentRemoved, onResolved } from '../services/notes';

const IssueRef = z.looseObject({ id: z.string().optional(), key: z.string().regex(ISSUE_KEY_RE) });

const CommentedEvent = z.looseObject({
  issue: IssueRef,
  comment: z.looseObject({ id: z.string().min(1) }),
});

const DeletedEvent = z.looseObject({
  issue: IssueRef.optional(),
  comment: z.looseObject({ id: z.string().min(1) }),
});

const UpdatedEvent = z.looseObject({
  issue: IssueRef,
  changelog: z
    .looseObject({ items: z.array(z.looseObject({ field: z.string().optional() })) })
    .optional(),
});

const ConfirmBody = z.object({ issueKey: z.string().regex(ISSUE_KEY_RE), commentId: z.string() });

async function handle<T>(
  name: string,
  event: unknown,
  schema: z.ZodType<T>,
  deps: Deps,
  run: (input: T) => Promise<unknown>,
): Promise<undefined> {
  const parsed = schema.safeParse(event);
  if (!parsed.success) {
    deps.log.warn(`${name}: unexpected event shape`);
    return undefined;
  }
  try {
    deps.log.info(name, { result: (await run(parsed.data)) as never });
  } catch (error) {
    // No retry: the panel recomputes from Jira when it opens (spec §11).
    deps.log.warn(`${name} failed`, { error: errorName(error) });
  }
  return undefined;
}

export const handleCommented = (event: unknown, deps: Deps) =>
  handle('comment', event, CommentedEvent, deps, (e) =>
    onComment({ issueKey: e.issue.key, commentId: e.comment.id }, deps),
  );

export const handleCommentDeleted = (event: unknown, deps: Deps) =>
  handle('comment deleted', event, DeletedEvent, deps, (e) =>
    onCommentRemoved({ issueKey: e.issue?.key ?? null, commentId: e.comment.id }, deps),
  );

export const handleIssueUpdated = (event: unknown, deps: Deps) =>
  handle('issue updated', event, UpdatedEvent, deps, async (e) => {
    const fields = (e.changelog?.items ?? []).map((i) => i.field);
    if (!fields.includes('status') && !fields.includes('resolution')) return 'ignored';
    return onResolved(e.issue.key, deps);
  });

export const handleConfirm = (event: unknown, deps: Deps) =>
  handle('confirm', field(event), ConfirmBody, deps, (job: ConfirmJob) => confirmNote(job, deps));

export async function handleDaily(deps: Deps): Promise<void> {
  try {
    deps.log.info('daily sweep', await dailySweep(deps));
  } catch (error) {
    deps.log.warn('daily sweep failed', { error: errorName(error) });
  }
}

/** The queue event carries the job in `body`. */
function field(event: unknown): unknown {
  return typeof event === 'object' && event !== null
    ? (event as { body?: unknown }).body
    : undefined;
}
