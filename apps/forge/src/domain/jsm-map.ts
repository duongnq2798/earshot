import {
  type Actor,
  adfToText,
  type NoteInput,
  type Organization,
  type Person,
  type RawEvent,
  type RequestPeople,
} from '@earshot/engine';
import { DEMO_PROPERTY_KEY, type DemoMark, readDemoMark, shiftSnapshot } from './demo-shift';

/** The parts of Jira and JSM REST replies Earshot reads (checked on the development site). */
export interface RawUser {
  accountId: string;
  displayName?: string;
  accountType?: string;
}

export interface RawIssue {
  id: string;
  key: string;
  fields: Record<string, unknown>;
  /** Field ID to field name, from `expand=names`. */
  names: Record<string, string>;
  /** Issue properties asked for with `properties=` (the demo mark). */
  properties?: Record<string, unknown>;
}

export interface RawHistoryItem {
  field: string;
  from: string | null;
  to: string | null;
  fromString: string | null;
  toString: string | null;
}

export interface RawHistory {
  id: string;
  created: string;
  author?: RawUser;
  items: RawHistoryItem[];
}

export interface RawComment {
  id: string;
  author?: RawUser;
  body: unknown;
  created: string;
  updated?: string;
  jsdPublic?: boolean;
}

export interface RawStatus {
  status: string;
  statusDate: { iso8601: string };
}

export interface RawRequest {
  issue: RawIssue;
  /** Changelog, oldest first (`/issue/{key}/changelog`). */
  histories: RawHistory[];
  /** Comments, oldest first (`/issue/{key}/comment?orderBy=created`). */
  comments: RawComment[];
  /** Customer-facing status history, newest first, one entry per transition (servicedeskapi). */
  statuses: RawStatus[];
  /** Notes Earshot saw being changed to public (findings cleared as made_public). */
  madePublic: Set<string>;
}

export interface NoteRecord {
  id: string;
  actor: Actor;
  isPublic: boolean;
  text: string;
  created: string;
  updated: string;
}

/** Everything the services need about one request, already in engine terms. */
export interface RequestSnapshot {
  issueId: string;
  issueKey: string;
  projectKey: string;
  summary: string;
  done: boolean;
  resolvedAt: string | null;
  people: RequestPeople;
  events: RawEvent[];
  comments: NoteRecord[];
  /** Display names of support-side people and bots on the request. */
  supportNames: string[];
  /** Set on demo requests only: their ages are simulated (spec §13). */
  demo: DemoMark | null;
}

export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

const iso = (value: string) => {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? value : new Date(ms).toISOString();
};

const isUser = (value: unknown): value is RawUser =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { accountId?: unknown }).accountId === 'string';

const person = (user: RawUser): Person => ({
  accountId: user.accountId,
  displayName: user.displayName ?? 'Unknown',
});

function fieldByName(issue: RawIssue, name: string): unknown {
  const id = Object.keys(issue.names).find((key) => issue.names[key] === name);
  return id === undefined ? undefined : issue.fields[id];
}

/** Who someone is on this request: apps are support-side bots; customers are the people it serves. */
export function actorOf(user: RawUser | null | undefined, customers: Set<string>): Actor {
  const accountId = user?.accountId ?? 'unknown';
  const displayName = user?.displayName ?? 'Unknown';
  if (user?.accountType === 'app') {
    const kind = /automation/i.test(displayName)
      ? 'automation'
      : /\bagent\b|rovo/i.test(displayName)
        ? 'agent'
        : 'app';
    return { accountId, displayName, kind, side: 'support' };
  }
  const side =
    user?.accountType === 'customer' || customers.has(accountId) ? 'customer' : 'support';
  return { accountId, displayName, kind: 'human', side };
}

const split = (value: string | null) =>
  (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');

function peopleOf(issue: RawIssue): RequestPeople {
  const reporterField = issue.fields.reporter;
  const reporter = isUser(reporterField)
    ? person(reporterField)
    : { accountId: 'unknown', displayName: 'Unknown' };
  const participantsField = fieldByName(issue, 'Request participants');
  const participants = Array.isArray(participantsField)
    ? participantsField.filter(isUser).map(person)
    : [];
  const organizationsField = fieldByName(issue, 'Organizations');
  const organizations: Organization[] = Array.isArray(organizationsField)
    ? organizationsField.flatMap((o: { id?: unknown; name?: unknown }) =>
        (typeof o.id === 'string' || typeof o.id === 'number') && typeof o.name === 'string'
          ? [{ id: String(o.id), name: o.name }]
          : [],
      )
    : [];
  return { reporter, participants, organizations };
}

function historyEvents(raw: RawRequest, customers: Set<string>): RawEvent[] {
  const statusItems = raw.histories.flatMap((h) => h.items.filter((i) => i.field === 'status'));
  const customerNames = [...raw.statuses].reverse().map((s) => s.status);
  // One servicedeskapi entry per transition: pair them by order when the counts agree.
  const paired = customerNames.length === statusItems.length;
  const events: RawEvent[] = [];
  let done = false;
  let statusIndex = 0;
  for (const history of raw.histories) {
    const actor = actorOf(history.author, customers);
    const at = iso(history.created);
    const wasDone = done;
    for (const item of history.items) {
      if (item.field === 'resolution') done = item.to !== null && item.to !== '';
    }
    for (const [n, item] of history.items.entries()) {
      const id = `h:${history.id}:${n}`;
      if (item.field === 'status') {
        const i = statusIndex++;
        const internal = item.toString ?? 'Unknown';
        events.push({
          id,
          at,
          actor,
          type: 'status',
          to: internal,
          customerFrom: paired ? (customerNames[i - 1] ?? null) : item.fromString,
          customerTo: paired ? (customerNames[i] ?? internal) : internal,
          done,
          wasDone,
        });
      } else if (item.field === 'Request participants') {
        const before = new Set(split(item.from));
        const ids = split(item.to);
        const names = split(item.toString);
        const added = ids.flatMap((accountId, k) =>
          before.has(accountId)
            ? []
            : [
                {
                  accountId,
                  displayName: names.length === ids.length ? (names[k] ?? 'Unknown') : 'Unknown',
                },
              ],
        );
        if (added.length > 0) events.push({ id, at, actor, type: 'participant_added', added });
      } else if (item.field === 'Organizations') {
        const before = new Set(item.from?.match(/\d+/g) ?? []);
        const ids = item.to?.match(/\d+/g) ?? [];
        const names = split(item.toString);
        ids.forEach((orgId, k) => {
          if (before.has(orgId)) return;
          const name =
            names.length === ids.length ? (names[k] ?? 'an organization') : 'an organization';
          events.push({
            id: `${id}:${orgId}`,
            at,
            actor,
            type: 'organization_added',
            organization: { id: orgId, name },
          });
        });
      }
    }
  }
  return events;
}

/** Maps the REST replies for one request to a snapshot in engine terms. */
export function mapSnapshot(raw: RawRequest): RequestSnapshot {
  const { issue } = raw;
  const people = peopleOf(issue);
  const customers = new Set([
    people.reporter.accountId,
    ...people.participants.map((p) => p.accountId),
  ]);
  const comments: NoteRecord[] = raw.comments.map((c) => ({
    id: c.id,
    actor: actorOf(c.author, customers),
    isPublic: c.jsdPublic !== false,
    text: adfToText(c.body),
    created: iso(c.created),
    updated: iso(c.updated ?? c.created),
  }));
  const creator = isUser(issue.fields.creator) ? issue.fields.creator : null;
  const created: RawEvent = {
    id: `created:${issue.id}`,
    at: iso(String(issue.fields.created ?? '')),
    actor: actorOf(creator, customers),
    type: 'created',
    channel:
      creator?.accountType === 'customer' || creator?.accountId === people.reporter.accountId
        ? 'portal'
        : 'other',
  };
  const commentEvents: RawEvent[] = comments.map((c) => {
    const madePublic = c.isPublic && raw.madePublic.has(c.id);
    return {
      id: `c:${c.id}`,
      at: madePublic ? c.updated : c.created,
      actor: c.actor,
      type: 'comment',
      commentId: c.id,
      isPublic: c.isPublic,
      ...(madePublic ? { madePublic: true } : {}),
      text: c.text,
    };
  });
  const status = issue.fields.status as { statusCategory?: { key?: string } } | undefined;
  const resolved = issue.fields.resolutiondate;
  const assignee = isUser(issue.fields.assignee) ? issue.fields.assignee : null;
  const supportNames = [
    ...new Set(
      [...comments.map((c) => c.actor), ...(assignee ? [actorOf(assignee, customers)] : [])]
        .filter((a) => a.side === 'support' && a.accountId !== 'unknown')
        .map((a) => a.displayName),
    ),
  ];
  const project = issue.fields.project as { key?: string } | undefined;
  const snapshot: RequestSnapshot = {
    issueId: issue.id,
    issueKey: issue.key,
    projectKey: project?.key ?? issue.key.slice(0, issue.key.lastIndexOf('-')),
    summary: typeof issue.fields.summary === 'string' ? issue.fields.summary : '',
    done: status?.statusCategory?.key === 'done',
    resolvedAt: typeof resolved === 'string' ? iso(resolved) : null,
    people,
    events: [created, ...commentEvents, ...historyEvents(raw, customers)],
    comments,
    supportNames,
    demo: null,
  };
  const mark = readDemoMark(issue.properties?.[DEMO_PROPERTY_KEY]);
  return mark ? shiftSnapshot(snapshot, mark) : snapshot;
}

/** Minutes from the note to the resolution when no support reply was made public in between. */
export function resolvedAfter(snapshot: RequestSnapshot, note: NoteRecord): number | null {
  if (!snapshot.done || snapshot.resolvedAt === null) return null;
  const from = Date.parse(note.created);
  const to = Date.parse(snapshot.resolvedAt);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return null;
  const replied = snapshot.comments.some((c) => {
    const at = Date.parse(c.created);
    return c.isPublic && c.actor.side === 'support' && at > from && at <= to;
  });
  return replied ? null : Math.round((to - from) / 60_000);
}

export function noteInputFor(snapshot: RequestSnapshot, note: NoteRecord): NoteInput {
  return {
    text: note.text,
    authorKind: note.actor.kind,
    reporter: snapshot.people.reporter,
    participants: snapshot.people.participants,
    colleagues: snapshot.supportNames.filter((name) => name !== note.actor.displayName),
    projectKey: snapshot.projectKey,
    resolvedAfterMinutes: resolvedAfter(snapshot, note),
  };
}
