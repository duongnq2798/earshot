import {
  type Expectation,
  expectedNotification,
  JSM_DEFAULT_SETTINGS,
  LIMITS_NOTE,
  type NotificationSettings,
  type NotifyEvent,
} from './notify.js';
import type { Actor, Organization, Person, RequestPeople } from './types.js';

export const TIMELINE_LIMIT = 200;
const QUOTE_MAX = 280;

interface EventBase {
  id: string;
  /** ISO 8601 time. */
  at: string;
  actor: Actor;
}

export type RawEvent =
  | (EventBase & { type: 'created'; channel: 'portal' | 'email' | 'other' })
  | (EventBase & {
      type: 'comment';
      commentId: string;
      isPublic: boolean;
      /** True when an internal note was changed to public (the event is that change). */
      madePublic?: boolean;
      text: string;
    })
  | (EventBase & {
      type: 'status';
      /** Internal status name. */
      to: string;
      /** Status name the customer saw before and after; equal when nothing changed for them. */
      customerFrom: string | null;
      customerTo: string;
      /** The new status is in the Done category; wasDone: the old one was. */
      done: boolean;
      wasDone: boolean;
    })
  | (EventBase & { type: 'participant_added'; added: Person[] })
  | (EventBase & { type: 'organization_added'; organization: Organization });

export interface TimelineEntry {
  id: string;
  at: string;
  actor: Actor;
  customerVisible: boolean;
  title: string;
  quote: string | null;
  expectation: Expectation;
}

export interface CustomerTimeline {
  entries: TimelineEntry[];
  /** Older events left out past the limit. */
  omitted: number;
  footer: string;
}

export function sortEvents(events: RawEvent[]): RawEvent[] {
  return [...events].sort((a, b) => {
    const time = Date.parse(a.at) - Date.parse(b.at);
    if (time !== 0) return time;
    if (a.id === b.id) return 0;
    return a.id < b.id ? -1 : 1;
  });
}

export function toNotifyEvent(event: RawEvent): NotifyEvent {
  const actorAccountId = event.actor.accountId;
  switch (event.type) {
    case 'created':
      return { type: 'request_created', actorAccountId, channel: event.channel };
    case 'comment':
      if (event.madePublic) return { type: 'comment_made_public', actorAccountId };
      return event.isPublic
        ? { type: 'public_comment', actorAccountId }
        : { type: 'internal_note', actorAccountId };
    case 'status':
      if (event.done && !event.wasDone) return { type: 'resolved', actorAccountId };
      if (!event.done && event.wasDone) return { type: 'reopened', actorAccountId };
      return {
        type: 'status_changed',
        actorAccountId,
        customerStatusChanged: event.customerFrom !== event.customerTo,
      };
    case 'participant_added':
      return { type: 'participant_added', actorAccountId, added: event.added };
    case 'organization_added':
      return { type: 'organization_added', actorAccountId, organization: event.organization };
  }
}

function summarize(event: RawEvent): {
  title: string;
  customerVisible: boolean;
  quote: string | null;
} {
  const who = event.actor.displayName;
  switch (event.type) {
    case 'created':
      return { title: `${who} raised the request`, customerVisible: true, quote: null };
    case 'comment': {
      const quote = event.text.slice(0, QUOTE_MAX);
      if (event.madePublic)
        return { title: `${who} changed a note to public`, customerVisible: true, quote };
      if (!event.isPublic) {
        return {
          title: `Internal note by ${who} (not visible to the customer)`,
          customerVisible: false,
          quote,
        };
      }
      const verb = event.actor.side === 'support' ? 'replied to the customer' : 'commented';
      return { title: `${who} ${verb}`, customerVisible: true, quote };
    }
    case 'status':
      if (event.customerFrom !== event.customerTo) {
        return {
          title: `Status shown to the customer: ${event.customerTo} (by its customer-facing name today)`,
          customerVisible: true,
          quote: null,
        };
      }
      return {
        title: `Status changed to ${event.to} (the customer still sees ${event.customerTo})`,
        customerVisible: false,
        quote: null,
      };
    case 'participant_added':
      return {
        title: `${event.added.map((p) => p.displayName).join(', ')} added to the request`,
        customerVisible: true,
        quote: null,
      };
    case 'organization_added':
      return {
        title: `Shared with ${event.organization.name}`,
        customerVisible: true,
        quote: null,
      };
  }
}

/**
 * The request as the customer saw it. `people` is the request's current state; participants and
 * organizations that an event added are left out of the expectations before that event.
 */
export function buildCustomerTimeline(
  events: RawEvent[],
  people: RequestPeople,
  settings: NotificationSettings = JSM_DEFAULT_SETTINGS,
  limit: number = TIMELINE_LIMIT,
): CustomerTimeline {
  const sorted = sortEvents(events);
  const addedLater = new Set(
    sorted.flatMap((e) => (e.type === 'participant_added' ? e.added.map((p) => p.accountId) : [])),
  );
  const sharedLater = new Set(
    sorted.flatMap((e) => (e.type === 'organization_added' ? [e.organization.id] : [])),
  );
  let participants = people.participants.filter((p) => !addedLater.has(p.accountId));
  let organizations = people.organizations.filter((o) => !sharedLater.has(o.id));

  const entries: TimelineEntry[] = sorted.map((event) => {
    const snapshot: RequestPeople = { reporter: people.reporter, participants, organizations };
    const expectation = expectedNotification(toNotifyEvent(event), snapshot, settings);
    if (event.type === 'participant_added') {
      const known = new Set(participants.map((p) => p.accountId));
      participants = [...participants, ...event.added.filter((p) => !known.has(p.accountId))];
    }
    if (
      event.type === 'organization_added' &&
      !organizations.some((o) => o.id === event.organization.id)
    ) {
      organizations = [...organizations, event.organization];
    }
    return { id: event.id, at: event.at, actor: event.actor, ...summarize(event), expectation };
  });

  const omitted = Math.max(0, entries.length - limit);
  return { entries: entries.slice(omitted), omitted, footer: LIMITS_NOTE };
}
