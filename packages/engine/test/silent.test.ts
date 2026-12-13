import { detectSilent, type RawEvent, workingDaysBetween } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const dana = {
  accountId: 'dana',
  displayName: 'Dana Whitfield',
  kind: 'human',
  side: 'customer',
} as const;
const tom = { accountId: 'tom', displayName: 'Tom Reyes', kind: 'human', side: 'support' } as const;

const created: RawEvent = {
  id: 'e1',
  at: '2026-12-07T09:00:00Z',
  actor: dana,
  type: 'created',
  channel: 'portal',
};
const note = (id: string, at: string): RawEvent => ({
  id,
  at,
  actor: tom,
  type: 'comment',
  commentId: id,
  isPublic: false,
  text: 'checking',
});
const internalStatus: RawEvent = {
  id: 's1',
  at: '2026-12-09T12:00:00Z',
  actor: tom,
  type: 'status',
  to: 'In Progress',
  customerFrom: 'Waiting for support',
  customerTo: 'Waiting for support',
  done: false,
  wasDone: false,
};
const busy = [
  created,
  note('n1', '2026-12-08T10:00:00Z'),
  note('n2', '2026-12-09T10:00:00Z'),
  internalStatus,
];
const NOW = '2026-12-11T10:00:00Z'; // a Friday

describe('workingDaysBetween', () => {
  it('counts weekdays after the start date up to the end date', () => {
    expect(workingDaysBetween('2026-12-11T17:00:00Z', '2026-12-14T08:00:00Z')).toBe(1); // Fri to Mon
    expect(workingDaysBetween('2026-12-14T08:00:00Z', '2026-12-17T08:00:00Z')).toBe(3); // Mon to Thu
    expect(workingDaysBetween('2026-12-14T08:00:00Z', '2026-12-14T18:00:00Z')).toBe(0);
    expect(workingDaysBetween('2026-12-17T08:00:00Z', '2026-12-14T08:00:00Z')).toBe(0);
  });
});

describe('detectSilent', () => {
  it('flags a waiting customer while the team is busy inside', () => {
    expect(detectSilent(busy, false, NOW)).toEqual({
      flagged: true,
      waiting: true,
      workingDays: 4,
      internalNotes: 2,
      internalStatusChanges: 1,
      since: '2026-12-07T09:00:00Z',
      text: '2 internal notes, 1 status change, 0 customer-visible updates in 4 working days',
    });
  });

  it('does not flag once support replied in public', () => {
    const reply: RawEvent = {
      id: 'r',
      at: '2026-12-10T09:00:00Z',
      actor: tom,
      type: 'comment',
      commentId: 'r',
      isPublic: true,
      text: 'Hi Dana',
    };
    expect(detectSilent([...busy, reply], false, NOW)).toMatchObject({
      flagged: false,
      waiting: false,
    });
  });

  it("counts from the customer's latest message after a reply", () => {
    const reply: RawEvent = {
      id: 'r',
      at: '2026-12-08T11:00:00Z',
      actor: tom,
      type: 'comment',
      commentId: 'r',
      isPublic: true,
      text: 'Hi Dana',
    };
    const again: RawEvent = {
      id: 'c',
      at: '2026-12-10T09:00:00Z',
      actor: dana,
      type: 'comment',
      commentId: 'c',
      isPublic: true,
      text: 'Still broken',
    };
    const result = detectSilent([...busy, reply, again], false, NOW);
    expect(result).toMatchObject({
      waiting: true,
      workingDays: 1,
      since: '2026-12-10T09:00:00Z',
      flagged: false,
    });
  });

  it('does not flag done requests or quiet teams', () => {
    expect(detectSilent(busy, true, NOW).flagged).toBe(false);
    expect(detectSilent([created, note('n1', '2026-12-08T10:00:00Z')], false, NOW).flagged).toBe(
      false,
    );
  });
});

describe('detectSilent with no public reply yet (final review fix)', () => {
  it('flags a request raised by support on the customer behalf that never got a public reply', () => {
    const raisedBySupport: RawEvent = { ...created, actor: tom };
    const result = detectSilent(
      [
        raisedBySupport,
        note('n1', '2026-12-08T10:00:00Z'),
        note('n2', '2026-12-09T10:00:00Z'),
        note('n3', '2026-12-10T10:00:00Z'),
      ],
      false,
      '2026-12-14T09:00:00Z',
    );
    expect(result.waiting).toBe(true);
    expect(result.flagged).toBe(true);
  });
});
