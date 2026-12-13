import { buildCustomerTimeline, EVIDENCE_MAX, type Expectation } from '@earshot/engine';
import { z } from 'zod';
import { unseenId } from '../domain/finding';
import { toldJql } from '../domain/jql';
import { ISSUE_KEY_RE, type RequestSnapshot } from '../domain/jsm-map';
import { PROJECT_KEY_RE } from '../domain/settings';
import { DAY_MS } from '../keys';
import type { Deps } from '../ports';
import { listBlindSpots, type WindowDays } from './blindspots';
import { NOT_VISIBLE, UserError } from './errors';
import { preview, REPLY_MAX, repost } from './panel';

/**
 * The Rovo actions of spec §10.2. Inputs are written by a language model, so each is checked
 * here; every read runs as the asking user, so an action shows only what that person can see.
 */

/** Events per answer: enough for a conversation, small enough for the agent to read whole. */
export const ACTION_EVENTS_MAX = 40;
/** Requests read for "what was the customer told". */
export const TOLD_REQUESTS_MAX = 10;

const IssueKey = z.string().trim().regex(ISSUE_KEY_RE, 'Give a request key such as FERN-12.');
const ProjectKey = z.string().trim().regex(PROJECT_KEY_RE, 'Give a project key such as FERN.');
/** Days as the model writes them: a number is clamped to 1 to 90; anything else means 7. */
const Days = z
  .unknown()
  .transform((value) =>
    value === undefined || value === null || value === '' ? NaN : Number(value),
  )
  .transform((n) => (Number.isFinite(n) ? Math.min(90, Math.max(1, Math.round(n))) : 7));
const Name = z.string().trim().min(1).max(100);

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? 'Check the input.');
  return parsed.data;
}

const quoteOf = (text: string | null) =>
  text === null ? null : text.length > EVIDENCE_MAX ? `${text.slice(0, EVIDENCE_MAX)}…` : text;

async function snapshotOf(issueKey: string, deps: Deps): Promise<RequestSnapshot> {
  const snapshot = await deps.requests.load(issueKey, 'user');
  if (!snapshot) throw new UserError(NOT_VISIBLE);
  return snapshot;
}

async function timelineOf(snapshot: RequestSnapshot, deps: Deps) {
  const settings = await deps.settings.project(snapshot.projectKey);
  return buildCustomerTimeline(snapshot.events, snapshot.people, settings.notifications);
}

export interface ActionEvent {
  at: string;
  who: string;
  side: 'customer' | 'support';
  seenByCustomer: boolean;
  what: string;
  quote: string | null;
  email: Expectation['label'];
  emailText: string;
}

/** get-customer-view: the request as the customer saw it, latest events last. */
export async function customerView(input: unknown, deps: Deps) {
  const { issueKey } = parse(z.object({ issueKey: IssueKey }), input);
  const snapshot = await snapshotOf(issueKey, deps);
  const timeline = await timelineOf(snapshot, deps);
  const kept = timeline.entries.slice(-ACTION_EVENTS_MAX);
  const events: ActionEvent[] = kept.map((e) => ({
    at: e.at,
    who: e.actor.displayName,
    side: e.actor.side,
    seenByCustomer: e.customerVisible,
    what: e.title,
    quote: quoteOf(e.quote),
    email: e.expectation.label,
    emailText: e.expectation.text,
  }));
  return {
    issueKey: snapshot.issueKey,
    summary: snapshot.summary,
    demo: snapshot.demo !== null,
    events,
    omitted: timeline.omitted + timeline.entries.length - kept.length,
    footer: timeline.footer,
  };
}

/** explain-notification: the email JSM was expected to send for one comment, or why none. */
export async function explainNotification(input: unknown, deps: Deps) {
  const { issueKey, commentId } = parse(
    z.object({
      issueKey: IssueKey,
      commentId: z.coerce.string().regex(/^\d{1,20}$/, 'Give a comment ID.'),
    }),
    input,
  );
  const snapshot = await snapshotOf(issueKey, deps);
  const entry = (await timelineOf(snapshot, deps)).entries.find((e) => e.id === `c:${commentId}`);
  if (!entry) throw new UserError(`Earshot cannot find comment ${commentId} on ${issueKey}.`);
  return {
    issueKey,
    commentId,
    email: entry.expectation.label,
    text: entry.expectation.text,
    recipients: entry.expectation.recipients.map((r) => ({
      name: r.person.displayName,
      role: r.role,
    })),
    optInOrganizations: entry.expectation.optInOrganizations,
  };
}

/** The blind-spots window that covers the days asked for. */
const windowFor = (days: number): WindowDays => (days <= 7 ? 7 : days <= 30 ? 30 : 90);

/** list-unseen-replies: open misdirected-reply findings the caller can see. */
export async function unseenReplies(input: unknown, deps: Deps) {
  const { projectKey, days } = parse(
    z.object({ projectKey: ProjectKey, days: Days.default(30) }),
    input,
  );
  const spots = await listBlindSpots(projectKey, windowFor(days), deps);
  return {
    projectKey,
    days: spots.days,
    demo: spots.demo,
    replies: spots.unseen.map((r) => ({
      issueKey: r.issueKey,
      // The note's ID, for Repost as reply: without it the agent has nothing true to pass.
      commentId: r.id.slice('u:'.length),
      summary: r.summary,
      resolved: r.done,
      quote: r.evidence,
      reasons: r.reasons,
      writtenBy: r.authorKind,
      ageDays: r.ageDays,
    })),
  };
}

/** list-silent-requests: busy inside, silent outside, for the caller's visible requests. */
export async function silentRequests(input: unknown, deps: Deps) {
  const { projectKey } = parse(z.object({ projectKey: ProjectKey }), input);
  const spots = await listBlindSpots(projectKey, 90, deps);
  return {
    projectKey,
    demo: spots.demo,
    requests: spots.silent.map((r) => ({
      issueKey: r.issueKey,
      summary: r.summary,
      waitingDays: r.ageDays,
      evidence: r.evidence,
    })),
  };
}

/** what-was-customer-told: public replies an organization or a reporter received. */
export async function whatWasCustomerTold(input: unknown, deps: Deps) {
  const query = parse(
    z.object({
      organization: Name.optional(),
      reporter: Name.optional(),
      topic: Name.optional(),
      days: Days.default(7),
    }),
    input,
  );
  if (!query.organization && !query.reporter) {
    throw new UserError('Name an organization or a reporter.');
  }
  const keys = await deps.search.recent(toldJql(query), TOLD_REQUESTS_MAX);
  const since = Date.parse(deps.clock.now()) - query.days * DAY_MS;
  const org = query.organization?.toLowerCase();
  const reporter = query.reporter?.toLowerCase();
  const requests = [];
  for (const key of keys) {
    const snapshot = await deps.requests.load(key, 'user');
    if (!snapshot) continue;
    const people = snapshot.people;
    if (org && !people.organizations.some((o) => o.name.toLowerCase() === org)) continue;
    if (reporter && !people.reporter.displayName.toLowerCase().includes(reporter)) continue;
    const told = snapshot.comments
      .filter((c) => c.isPublic && c.actor.side === 'support' && Date.parse(c.created) >= since)
      .map((c) => ({ at: c.created, by: c.actor.displayName, quote: quoteOf(c.text) ?? '' }));
    if (told.length > 0) {
      requests.push({
        issueKey: snapshot.issueKey,
        summary: snapshot.summary,
        demo: snapshot.demo !== null,
        told,
      });
    }
  }
  return {
    days: query.days,
    checked: keys.length,
    // Demo requests show simulated times: the agent says so once (manifest prompt).
    demo: requests.some((r) => r.demo),
    requests,
    note: 'Replies shown on the customer portal. Emails about them were expected, not confirmed.',
  };
}

/** repost-as-reply: Post as reply to customer, from the agent; Rovo asks the user first. */
export async function repostAsReply(caller: { accountId: string }, input: unknown, deps: Deps) {
  const { issueKey, commentId, text } = parse(
    z.object({
      issueKey: IssueKey,
      commentId: z.coerce.string().regex(/^\d{1,20}$/, 'Give a comment ID.'),
      text: z.string().max(REPLY_MAX).optional(),
    }),
    input,
  );
  const ctx = { issueKey, accountId: caller.accountId };
  const findingId = unseenId(commentId);
  // Asked again after the reply went out: say so, the way the panel button does.
  await snapshotOf(issueKey, deps);
  const row = await deps.findings.get(findingId);
  if (row?.issueKey === issueKey && row.status === 'resent') {
    return { issueKey, commentId: row.resentCommentId ?? '', already: true };
  }
  const body = text?.trim() ? text : (await preview(ctx, findingId, deps)).text;
  const posted = await repost(ctx, findingId, body, deps);
  return { issueKey, ...posted };
}
