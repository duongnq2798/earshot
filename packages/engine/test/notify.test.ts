import {
  expectedNotification,
  JSM_DEFAULT_SETTINGS,
  LIMITS_NOTE,
  type RequestPeople,
} from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const dana = { accountId: 'dana', displayName: 'Dana Whitfield' };
const lee = { accountId: 'lee', displayName: 'Lee Okafor' };
const people: RequestPeople = {
  reporter: dana,
  participants: [lee],
  organizations: [{ id: '1', name: 'Kestrel Logistics' }],
};
const agent = 'tom';

describe('expectedNotification', () => {
  it('never emails for an internal note', () => {
    expect(expectedNotification({ type: 'internal_note', actorAccountId: agent }, people)).toEqual({
      label: 'no_email',
      recipients: [],
      optInOrganizations: [],
      text: 'No email: internal note',
    });
  });

  it('expects a public reply to reach the reporter, participants and opted-in members', () => {
    const e = expectedNotification({ type: 'public_comment', actorAccountId: agent }, people);
    expect(e.label).toBe('expected');
    expect(e.recipients.map((r) => r.role)).toEqual(['reporter', 'participant']);
    expect(e.text).toBe(
      'Expected: email to Dana (reporter), Lee (participant); members of Kestrel Logistics who opted in',
    );
  });

  it('leaves out the person who acted', () => {
    const e = expectedNotification({ type: 'public_comment', actorAccountId: 'dana' }, people);
    expect(e.recipients.map((r) => r.person.accountId)).toEqual(['lee']);
  });

  it('says when the project turned an event off', () => {
    const e = expectedNotification({ type: 'public_comment', actorAccountId: agent }, people, {
      ...JSM_DEFAULT_SETTINGS,
      publicCommentAdded: false,
    });
    expect(e).toMatchObject({
      label: 'no_email',
      text: `No email: "Public comment added" is off in this project's customer notifications`,
    });
  });

  it('reports a note made public as unknown until the admin says', () => {
    const event = { type: 'comment_made_public', actorAccountId: agent } as const;
    expect(expectedNotification(event, people)).toMatchObject({
      label: 'unknown',
      text: 'Unknown: changing a note to public notifies customers only if "Public comment edited" is on',
    });
    expect(
      expectedNotification(event, people, { ...JSM_DEFAULT_SETTINGS, publicCommentEdited: true })
        .label,
    ).toBe('expected');
  });

  it('emails nobody when the status the customer sees stays the same', () => {
    expect(
      expectedNotification(
        { type: 'status_changed', actorAccountId: agent, customerStatusChanged: false },
        people,
      ).text,
    ).toBe('No email: the status the customer sees did not change');
    expect(
      expectedNotification(
        { type: 'status_changed', actorAccountId: agent, customerStatusChanged: true },
        people,
      ).label,
    ).toBe('expected');
  });

  it('notifies only the added participants and the added organization', () => {
    const sam = { accountId: 'sam', displayName: 'Sam Patel' };
    expect(
      expectedNotification(
        { type: 'participant_added', actorAccountId: agent, added: [sam] },
        people,
      ).text,
    ).toBe('Expected: email to Sam (participant)');
    expect(
      expectedNotification(
        {
          type: 'organization_added',
          actorAccountId: agent,
          organization: { id: '2', name: 'Harbor & Pine' },
        },
        people,
      ).text,
    ).toBe(
      'Expected: email to members of Harbor & Pine (first notice only; later updates only if they opt in)',
    );
  });

  it('confirms portal and email requests, and is unsure about others', () => {
    expect(
      expectedNotification(
        { type: 'request_created', actorAccountId: 'dana', channel: 'portal' },
        people,
      ).text,
    ).toBe('Expected: email to Dana (reporter)');
    expect(
      expectedNotification(
        { type: 'request_created', actorAccountId: agent, channel: 'other' },
        people,
      ).label,
    ).toBe('unknown');
  });

  it('says when there is nobody else to notify', () => {
    const alone: RequestPeople = { reporter: dana, participants: [], organizations: [] };
    expect(expectedNotification({ type: 'resolved', actorAccountId: 'dana' }, alone).text).toBe(
      'No email: nobody else on the request to notify',
    );
  });

  it('keeps the limits note exact', () => {
    expect(LIMITS_NOTE).toBe("Earshot can't see unsubscribes or delivery.");
  });
});
