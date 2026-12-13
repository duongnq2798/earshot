import Resolver from '@forge/resolver';
import { actionHandlers } from './handlers/actions';
import { adminCalls, type Call, panelCalls, queueCalls } from './handlers/resolvers';
import {
  handleCommentDeleted,
  handleCommented,
  handleConfirm,
  handleDaily,
  handleIssueUpdated,
} from './handlers/triggers';
import { forgeDeps } from './infra/deps';
import { ensureSchema } from './infra/forge-sql';

export const onCommented = (event: unknown) => handleCommented(event, forgeDeps());
export const onCommentDeleted = (event: unknown) => handleCommentDeleted(event, forgeDeps());
export const onIssueUpdated = (event: unknown) => handleIssueUpdated(event, forgeDeps());
export const confirmConsumer = (event: unknown) => handleConfirm(event, forgeDeps());
export const dailySweep = () => handleDaily(forgeDeps());

/** Install and upgrade: create the tables before the first comment arrives. */
export async function onLifecycle(): Promise<void> {
  await ensureSchema();
}

function resolverOf(calls: Record<string, (call: Call) => Promise<unknown>>) {
  const resolver = new Resolver();
  for (const [name, run] of Object.entries(calls)) {
    resolver.define(name, ({ payload, context }) => run({ payload, context }) as never);
  }
  return resolver.getDefinitions();
}

export const panelResolver = resolverOf(panelCalls(forgeDeps));
export const queueResolver = resolverOf(queueCalls(forgeDeps));
export const adminResolver = resolverOf(adminCalls(forgeDeps));

const actions = actionHandlers(forgeDeps);
export const getCustomerViewAction = actions.getCustomerView;
export const explainNotificationAction = actions.explainNotification;
export const listUnseenRepliesAction = actions.listUnseenReplies;
export const listSilentRequestsAction = actions.listSilentRequests;
export const whatWasCustomerToldAction = actions.whatWasCustomerTold;
export const repostAsReplyAction = actions.repostAsReply;
