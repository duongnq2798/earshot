import { describe, expect, it } from 'vitest';
import {
  actorOf,
  mapSnapshot,
  noteInputFor,
  type RawHistory,
  resolvedAfter,
} from '../../src/domain/jsm-map';
import { AGENT, AUTOMATION, COLLEAGUE, CUSTOMER, comment, fixture, issue } from '../fixtures';

const status = (id: string, created: string, from: string, to: string): RawHistory => ({
  id,
  created,
  author: AGENT,
  items: [{ field: 'status', from: '1', to: '2', fromString: from, toString: to }],
});

const map = (overrides: Parameters<typeof fixture>[0]) =>
  mapSnapshot({ ...fixture(overrides), madePublic: new Set() });

describe('actorOf', () => {
  const customers = new Set(['acc-part']);
  it('tells automation, agents and other apps apart', () => {
    expect(actorOf(AUTOMATION, customers)).toMatchObject({ kind: 'automation', side: 'support' });
    expect(
      actorOf({ accountId: 'a', displayName: 'Rovo Service Agent', accountType: 'app' }, customers)
        .kind,
    ).toBe('agent');
    expect(
      actorOf({ accountId: 'a', displayName: 'Slack', accountType: 'app' }, customers).kind,
    ).toBe('app');
  });

  it('puts customers and request participants on the customer side', () => {
    expect(actorOf(CUSTOMER, customers).side).toBe('customer');
    expect(
      actorOf({ accountId: 'acc-part', displayName: 'Colleague of Maria' }, customers).side,
    ).toBe('customer');
    expect(actorOf(COLLEAGUE, customers)).toMatchObject({ kind: 'human', side: 'support' });
    expect(actorOf(undefined, customers)).toMatchObject({ accountId: 'unknown', side: 'support' });
  });
});

describe('mapSnapshot', () => {
  it('reads people from field names, not fixed field IDs', () => {
    const raw = issue('HR-3', {
      customfield_10027: [
        { accountId: 'acc-p', displayName: 'Ana Silva', accountType: 'customer' },
      ],
      customfield_10002: [{ id: 7, name: 'Acme Ltd' }],
    });
    const snapshot = map({ issue: raw });
    expect(snapshot.people).toEqual({
      reporter: { accountId: 'acc-cust', displayName: 'Maria Lopez' },
      participants: [{ accountId: 'acc-p', displayName: 'Ana Silva' }],
      organizations: [{ id: '7', name: 'Acme Ltd' }],
    });
    expect(snapshot.projectKey).toBe('HR');
  });

  it('pairs each transition with the customer-facing name by order (history is newest first)', () => {
    const snapshot = map({
      histories: [
        status('1', '2026-12-08T10:00:00.000+0000', 'Open', 'In Progress'),
        status('2', '2026-12-09T10:00:00.000+0000', 'In Progress', 'Waiting for support'),
      ],
      statuses: [
        { status: 'Being worked on', statusDate: { iso8601: '2026-12-09T10:00:00+0000' } },
        { status: 'Being worked on', statusDate: { iso8601: '2026-12-08T10:00:00+0000' } },
      ],
    });
    const changes = snapshot.events.filter((e) => e.type === 'status');
    expect(changes).toMatchObject([
      { to: 'In Progress', customerFrom: null, customerTo: 'Being worked on' },
      { to: 'Waiting for support', customerFrom: 'Being worked on', customerTo: 'Being worked on' },
    ]);
  });

  it('falls back to internal names when the two histories do not line up', () => {
    const snapshot = map({
      histories: [status('1', '2026-12-08T10:00:00.000+0000', 'Open', 'In Progress')],
      statuses: [],
    });
    expect(snapshot.events.find((e) => e.type === 'status')).toMatchObject({
      customerFrom: 'Open',
      customerTo: 'In Progress',
    });
  });

  it('follows the resolution field for done and was-done', () => {
    const resolved: RawHistory = {
      id: '3',
      created: '2026-12-09T10:00:00.000+0000',
      author: AGENT,
      items: [
        { field: 'resolution', from: null, to: '10000', fromString: null, toString: 'Done' },
        { field: 'status', from: '2', to: '3', fromString: 'In Progress', toString: 'Resolved' },
      ],
    };
    const reopened: RawHistory = {
      id: '4',
      created: '2026-12-10T10:00:00.000+0000',
      author: CUSTOMER,
      items: [
        { field: 'resolution', from: '10000', to: null, fromString: 'Done', toString: null },
        { field: 'status', from: '3', to: '2', fromString: 'Resolved', toString: 'In Progress' },
      ],
    };
    const changes = map({ histories: [resolved, reopened] }).events.filter(
      (e) => e.type === 'status',
    );
    expect(changes).toMatchObject([
      { done: true, wasDone: false },
      { done: false, wasDone: true },
    ]);
  });

  it('lists only newly added participants, named from the change', () => {
    const snapshot = map({
      histories: [
        {
          id: '5',
          created: '2026-12-09T10:00:00.000+0000',
          author: AGENT,
          items: [
            {
              field: 'Request participants',
              from: 'acc-a',
              to: 'acc-a, acc-b',
              fromString: 'Ana Silva',
              toString: 'Ana Silva, Ben Okafor',
            },
          ],
        },
      ],
    });
    expect(snapshot.events.find((e) => e.type === 'participant_added')).toMatchObject({
      added: [{ accountId: 'acc-b', displayName: 'Ben Okafor' }],
    });
  });

  it('turns comments into events with public flags and plain text', () => {
    const snapshot = map({
      comments: [
        comment('11', 'Internal: checking', { author: COLLEAGUE }),
        comment('12', 'Thanks!', { author: CUSTOMER, isPublic: true }),
      ],
    });
    expect(snapshot.comments.map((c) => [c.id, c.isPublic, c.actor.side, c.text])).toEqual([
      ['11', false, 'support', 'Internal: checking'],
      ['12', true, 'customer', 'Thanks!'],
    ]);
    expect(snapshot.events[0]).toMatchObject({ type: 'created', channel: 'portal' });
    expect(snapshot.supportNames).toEqual(['Priya Shah', 'Sam Agent']);
  });

  it('dates a note that was made public by its last update', () => {
    const snapshot = mapSnapshot({
      ...fixture({
        comments: [
          comment('13', 'Hi Maria', {
            isPublic: true,
            created: '2026-12-09T09:00:00.000+0000',
            updated: '2026-12-09T11:30:00.000+0000',
          }),
        ],
      }),
      madePublic: new Set(['13']),
    });
    expect(snapshot.events.find((e) => e.type === 'comment')).toMatchObject({
      madePublic: true,
      at: '2026-12-09T11:30:00.000Z',
    });
  });

  it('marks a request raised by an agent as created through another channel', () => {
    const snapshot = map({ issue: issue('HR-4', { creator: AGENT }) });
    expect(snapshot.events[0]).toMatchObject({ type: 'created', channel: 'other' });
  });
});

describe('resolvedAfter', () => {
  const done = (comments: ReturnType<typeof comment>[]) =>
    map({
      issue: issue('HR-5', {
        status: { name: 'Resolved', statusCategory: { key: 'done' } },
        resolutiondate: '2026-12-09T09:05:00.000+0000',
      }),
      comments,
    });

  it('counts minutes from the note to the resolution', () => {
    const snapshot = done([comment('21', 'Hi Maria, fixed.')]);
    const note = snapshot.comments[0];
    expect(note && resolvedAfter(snapshot, note)).toBe(5);
    expect(note && noteInputFor(snapshot, note).resolvedAfterMinutes).toBe(5);
  });

  it('gives nothing when a public reply came in between', () => {
    const snapshot = done([
      comment('21', 'Hi Maria, fixed.'),
      comment('22', 'Done, Maria!', { isPublic: true, created: '2026-12-09T09:02:00.000+0000' }),
    ]);
    const note = snapshot.comments[0];
    expect(note && resolvedAfter(snapshot, note)).toBeNull();
  });

  it('leaves the author out of the colleagues list', () => {
    const snapshot = map({
      comments: [comment('31', 'x'), comment('32', 'y', { author: COLLEAGUE })],
    });
    const note = snapshot.comments[0];
    expect(note && noteInputFor(snapshot, note).colleagues).toEqual(['Priya Shah']);
  });
});
