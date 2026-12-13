import type { Deps } from '../ports';
import {
  customerView,
  explainNotification,
  repostAsReply,
  silentRequests,
  unseenReplies,
  whatWasCustomerTold,
} from '../services/actions';
import { errorName, isConsentRequest, UserError } from '../services/errors';

export const ACTION_FAILED =
  'Earshot could not answer. Try again; if it keeps failing, a Jira admin can check the app logs.';
const NO_CALLER = 'Earshot could not tell who is asking, so it posted nothing.';

const obj = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The action's inputs sit at the top level of the payload; the platform adds `context` there. */
export function actionInput(payload: unknown): Record<string, unknown> {
  const { context: _context, ...inputs } = obj(payload);
  return inputs;
}

/** The asking user: Forge passes them in the function context; Rovo may also put them in the payload. */
export function actionCaller(payload: unknown, context: unknown): { accountId: string } | null {
  const ctx = obj(context);
  const candidates = [
    obj(ctx.principal).accountId,
    ctx.accountId,
    obj(obj(payload).context).accountId,
  ];
  const accountId = candidates.find((c): c is string => typeof c === 'string' && c.length > 0);
  return accountId ? { accountId } : null;
}

type Action = (payload: unknown, context?: unknown) => Promise<unknown>;

/**
 * The Rovo actions (spec §10.2). A refusal reaches the agent as its message; anything else is
 * logged by name only and answered with one safe message.
 */
export function actionHandlers(
  makeDeps: () => Deps,
): Record<
  | 'getCustomerView'
  | 'explainNotification'
  | 'listUnseenReplies'
  | 'listSilentRequests'
  | 'whatWasCustomerTold'
  | 'repostAsReply',
  Action
> {
  const run =
    (
      what: string,
      service: (input: unknown, deps: Deps, payload: unknown, context: unknown) => Promise<unknown>,
    ): Action =>
    async (payload, context) => {
      const deps = makeDeps();
      try {
        const answer = await service(actionInput(payload), deps, payload, context);
        deps.log.info('action done', { action: what, chars: JSON.stringify(answer).length });
        return answer;
      } catch (error) {
        if (error instanceof UserError) throw new Error(error.message);
        if (isConsentRequest(error)) throw error;
        deps.log.warn(`${what} failed`, { error: errorName(error) });
        throw new Error(ACTION_FAILED);
      }
    };
  return {
    getCustomerView: run('get-customer-view', (input, deps) => customerView(input, deps)),
    explainNotification: run('explain-notification', (input, deps) =>
      explainNotification(input, deps),
    ),
    listUnseenReplies: run('list-unseen-replies', (input, deps) => unseenReplies(input, deps)),
    listSilentRequests: run('list-silent-requests', (input, deps) => silentRequests(input, deps)),
    whatWasCustomerTold: run('what-was-customer-told', (input, deps) =>
      whatWasCustomerTold(input, deps),
    ),
    repostAsReply: run('repost-as-reply', (input, deps, payload, context) => {
      const caller = actionCaller(payload, context);
      if (!caller) throw new UserError(NO_CALLER);
      return repostAsReply(caller, input, deps);
    }),
  };
}
