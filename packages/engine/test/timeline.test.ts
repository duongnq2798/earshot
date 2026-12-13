import { buildCustomerTimeline, LIMITS_NOTE, type RawEvent, sortEvents } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const dana = {
  accountId: 'dana',
  displayName: 'Dana Whitfield',
  kind: 'human',
  side: 'customer',
} as const;
const tom = { accountId: 'tom', displayName: 'Tom Reyes', kind: 'human', side: 'support' } as const;
const lee = { accountId: 'lee', displayName: 'Lee Okafor' };

const events: RawEvent[] = [
  {
    id: 'e6',
    at: '2026-12-11T10:00:00Z',
    actor: tom,
    type: 'status',
    to: 'Done',
    customerFrom: 'Waiting for support',
    customerTo: 'Resolved',
    done: true,
    wasDone: false,
  },
  { id: 'e1', at: '2026-12-07T09:00:00Z', actor: dana, type: 'created', channel: 'portal' },
  {
    id: 'e2',
    at: '2026-12-08T09:00:00Z',
    actor: tom,
    type: 'comment',
    commentId: 'c1',
    isPublic: false,
    text: 'Hi Dana, the export is fixed.',
  },
  {
    id: 'e3',
    at: '2026-12-08T10:00:00Z',
    actor: tom,
    type: 'status',
    to: 'In Progress',
    customerFrom: 'Waiting for support',
    customerTo: 'Waiting for support',
    done: false,
    wasDone: false,
  },
  {
    id: 'e4',
    at: '2026-12-09T09:00:00Z',
    actor: tom,
    type: 'comment',
    commentId: 'c2',
    isPublic: true,
    text: 'Hi Dana, it works again.',
  },
  { id: 'e5', at: '2026-12-10T09:00:00Z', actor: tom, type: 'participant_added', added: [lee] },
];
const people = { reporter: dana, participants: [lee], organizations: [] };

describe('buildCustomerTimeline', () => {
  it('orders events and labels what the customer saw and was emailed', () => {
    const timeline = buildCustomerTimeline(events, people);
    expect(timeline.entries.map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6']);
    expect(timeline.footer).toBe(LIMITS_NOTE);
    expect(timeline.omitted).toBe(0);

    const [created, note, status, reply, added, resolved] = timeline.entries;
    expect(created).toMatchObject({
      customerVisible: true,
      title: 'Dana Whitfield raised the request',
    });
    expect(note).toMatchObject({
      customerVisible: false,
      title: 'Internal note by Tom Reyes (not visible to the customer)',
      quote: 'Hi Dana, the export is fixed.',
    });
    expect(note?.expectation.text).toBe('No email: internal note');
    expect(status).toMatchObject({
      customerVisible: false,
      title: 'Status changed to In Progress (the customer still sees Waiting for support)',
    });
    // Lee joined after the reply, so only Dana was expected to get it.
    expect(reply?.expectation.text).toBe('Expected: email to Dana (reporter)');
    expect(reply?.title).toBe('Tom Reyes replied to the customer');
    expect(added?.expectation.text).toBe('Expected: email to Lee (participant)');
    expect(resolved).toMatchObject({
      customerVisible: true,
      title: 'Status shown to the customer: Resolved (by its customer-facing name today)',
    });
    expect(resolved?.expectation.text).toBe(
      'Expected: email to Dana (reporter), Lee (participant)',
    );
  });

  it('keeps only the latest events past the limit', () => {
    const timeline = buildCustomerTimeline(events, people, undefined, 2);
    expect(timeline.entries.map((e) => e.id)).toEqual(['e5', 'e6']);
    expect(timeline.omitted).toBe(4);
  });

  it('labels a note made public as unknown', () => {
    const made: RawEvent = {
      id: 'm',
      at: '2026-12-08T11:00:00Z',
      actor: tom,
      type: 'comment',
      commentId: 'c1',
      isPublic: true,
      madePublic: true,
      text: 'Hi Dana',
    };
    const [entry] = buildCustomerTimeline([made], people).entries;
    expect(entry?.title).toBe('Tom Reyes changed a note to public');
    expect(entry?.expectation.label).toBe('unknown');
  });

  // Review Focus 4
  it('sorts equal times by id, stably', () => {
    const a: RawEvent = {
      id: 'b',
      at: '2026-12-08T09:00:00Z',
      actor: dana,
      type: 'created',
      channel: 'portal',
    };
    const b: RawEvent = {
      id: 'a',
      at: '2026-12-08T09:00:00Z',
      actor: tom,
      type: 'comment',
      commentId: 'x',
      isPublic: false,
      text: 'x',
    };
    expect(sortEvents([a, b]).map((e) => e.id)).toEqual(['a', 'b']);
  });
});
