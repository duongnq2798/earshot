import { firstName } from './rules.js';
import type { Organization, Person, RequestPeople } from './types.js';

/** Mirrors Project settings > Customer notifications. Source: plan-1 evidence S1. */
export interface NotificationSettings {
  requestCreated: boolean;
  publicCommentAdded: boolean;
  /** null: unknown; JSM's default is not documented, so Earshot says Unknown until the admin sets it. */
  publicCommentEdited: boolean | null;
  customerVisibleStatusChanged: boolean;
  requestResolved: boolean;
  requestReopened: boolean;
  participantAdded: boolean;
  organizationAdded: boolean;
}

export const JSM_DEFAULT_SETTINGS: NotificationSettings = {
  requestCreated: true,
  publicCommentAdded: true,
  publicCommentEdited: null,
  customerVisibleStatusChanged: true,
  requestResolved: true,
  requestReopened: true,
  participantAdded: true,
  organizationAdded: true,
};

export const LIMITS_NOTE = "Earshot can't see unsubscribes or delivery.";

export type NotifyEvent =
  | { type: 'request_created'; actorAccountId: string; channel: 'portal' | 'email' | 'other' }
  | { type: 'public_comment'; actorAccountId: string }
  | { type: 'internal_note'; actorAccountId: string }
  | { type: 'comment_made_public'; actorAccountId: string }
  | { type: 'public_comment_edited'; actorAccountId: string }
  | { type: 'status_changed'; actorAccountId: string; customerStatusChanged: boolean }
  | { type: 'resolved'; actorAccountId: string }
  | { type: 'reopened'; actorAccountId: string }
  | { type: 'participant_added'; actorAccountId: string; added: Person[] }
  | { type: 'organization_added'; actorAccountId: string; organization: Organization };

export type Role = 'reporter' | 'participant';

export interface Recipient {
  person: Person;
  role: Role;
}

export interface Expectation {
  label: 'expected' | 'no_email' | 'unknown';
  recipients: Recipient[];
  /** Organizations whose members get it only if they opted in on the portal. */
  optInOrganizations: string[];
  text: string;
}

const noEmail = (text: string): Expectation => ({
  label: 'no_email',
  recipients: [],
  optInOrganizations: [],
  text,
});

const unknown = (text: string): Expectation => ({
  label: 'unknown',
  recipients: [],
  optInOrganizations: [],
  text,
});

const off = (setting: string): Expectation =>
  noEmail(`No email: "${setting}" is off in this project's customer notifications`);

function involved(people: RequestPeople, actorAccountId: string): Recipient[] {
  const all: Recipient[] = [
    { person: people.reporter, role: 'reporter' },
    ...people.participants.map((person) => ({ person, role: 'participant' as const })),
  ];
  const seen = new Set<string>();
  return all.filter(({ person }) => {
    if (person.accountId === actorAccountId || seen.has(person.accountId)) return false;
    seen.add(person.accountId);
    return true;
  });
}

function expected(recipients: Recipient[], organizations: string[]): Expectation {
  if (recipients.length === 0 && organizations.length === 0) {
    return noEmail('No email: nobody else on the request to notify');
  }
  const parts: string[] = [];
  if (recipients.length > 0) {
    parts.push(recipients.map((r) => `${firstName(r.person.displayName)} (${r.role})`).join(', '));
  }
  if (organizations.length > 0) parts.push(`members of ${organizations.join(', ')} who opted in`);
  return {
    label: 'expected',
    recipients,
    optInOrganizations: organizations,
    text: `Expected: email to ${parts.join('; ')}`,
  };
}

/** What JSM was expected to email for one event, given the people on the request at that moment. */
export function expectedNotification(
  event: NotifyEvent,
  people: RequestPeople,
  settings: NotificationSettings = JSM_DEFAULT_SETTINGS,
): Expectation {
  const organizations = people.organizations.map((o) => o.name);
  switch (event.type) {
    case 'internal_note':
      return noEmail('No email: internal note');
    case 'request_created':
      if (event.channel === 'other') {
        return unknown(
          'Unknown: JSM confirms requests that customers raise on the portal or by email; this one was raised another way',
        );
      }
      if (!settings.requestCreated) return off('Request created');
      return expected([{ person: people.reporter, role: 'reporter' }], []);
    case 'public_comment':
      if (!settings.publicCommentAdded) return off('Public comment added');
      return expected(involved(people, event.actorAccountId), organizations);
    case 'comment_made_public':
    case 'public_comment_edited': {
      const what =
        event.type === 'comment_made_public'
          ? 'changing a note to public'
          : 'editing a public comment';
      if (settings.publicCommentEdited === null) {
        return unknown(`Unknown: ${what} notifies customers only if "Public comment edited" is on`);
      }
      if (!settings.publicCommentEdited) return off('Public comment edited');
      return expected(involved(people, event.actorAccountId), organizations);
    }
    case 'status_changed':
      if (!event.customerStatusChanged) {
        return noEmail('No email: the status the customer sees did not change');
      }
      if (!settings.customerVisibleStatusChanged) return off('Customer-visible status changed');
      return expected(involved(people, event.actorAccountId), organizations);
    case 'resolved':
      if (!settings.requestResolved) return off('Request resolved');
      return expected(involved(people, event.actorAccountId), organizations);
    case 'reopened':
      if (!settings.requestReopened) return off('Request reopened');
      return expected(involved(people, event.actorAccountId), organizations);
    case 'participant_added':
      if (!settings.participantAdded) return off('Participant added');
      return expected(
        event.added
          .filter((p) => p.accountId !== event.actorAccountId)
          .map((person) => ({ person, role: 'participant' as const })),
        [],
      );
    case 'organization_added':
      if (!settings.organizationAdded) return off('Organization added');
      return {
        label: 'expected',
        recipients: [],
        optInOrganizations: [event.organization.name],
        text: `Expected: email to members of ${event.organization.name} (first notice only; later updates only if they opt in)`,
      };
  }
}
