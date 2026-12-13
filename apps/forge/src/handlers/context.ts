import { z } from 'zod';
import { ISSUE_KEY_RE } from '../domain/jsm-map';
import { PROJECT_KEY_RE } from '../domain/settings';
import { UserError } from '../services/errors';

const Account = z.looseObject({ accountId: z.string().min(1).max(128) });

const PanelContextSchema = Account.extend({
  extension: z.looseObject({ issue: z.looseObject({ key: z.string().regex(ISSUE_KEY_RE) }) }),
});

const QueueContextSchema = Account.extend({
  extension: z.looseObject({ project: z.looseObject({ key: z.string().regex(PROJECT_KEY_RE) }) }),
});

/** Reads the request from the Forge context, never from the payload the browser sends. */
export function panelContext(context: unknown): { issueKey: string; accountId: string } {
  const parsed = PanelContextSchema.safeParse(context);
  if (!parsed.success) throw new UserError('Open Earshot from a Jira request.');
  return { issueKey: parsed.data.extension.issue.key, accountId: parsed.data.accountId };
}

export function queueContext(context: unknown): { projectKey: string; accountId: string } {
  const parsed = QueueContextSchema.safeParse(context);
  if (!parsed.success) throw new UserError('Open Customer blind spots from a service project.');
  return { projectKey: parsed.data.extension.project.key, accountId: parsed.data.accountId };
}

/** The admin page's caller, from the Forge context. */
export function adminContext(context: unknown): { accountId: string } {
  const parsed = Account.safeParse(context);
  if (!parsed.success) throw new UserError('Open Earshot from the Jira admin settings.');
  return { accountId: parsed.data.accountId };
}

/** A string field of the payload, or undefined. */
export function field(payload: unknown, name: string): unknown {
  return typeof payload === 'object' && payload !== null
    ? (payload as Record<string, unknown>)[name]
    : undefined;
}
