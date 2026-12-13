import { decide, type SilentResult, scoreNote } from '@earshot/engine';
import { describe, expect, it } from 'vitest';
import {
  projectOf,
  silentFinding,
  toProperty,
  unseenFinding,
  withStatus,
} from '../../src/domain/finding';

const decision = decide(
  scoreNote({
    text: 'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.',
    authorKind: 'human',
    reporter: { accountId: 'acc-cust', displayName: 'Maria Lopez' },
    participants: [],
    colleagues: [],
    projectKey: 'HR',
    resolvedAfterMinutes: null,
  }),
  { status: 'not-needed' },
);

const unseen = (now: string) =>
  unseenFinding({
    issueKey: 'HR-12',
    commentId: '501',
    decision,
    authorKind: 'human',
    contentHash: 'h1',
    now,
    previous: null,
  });

const silent = (since: string): SilentResult => ({
  flagged: true,
  waiting: true,
  workingDays: 4,
  internalNotes: 3,
  internalStatusChanges: 0,
  since,
  text: 'The customer has heard nothing for 4 working days.',
});

describe('findings', () => {
  it('keys unseen findings by comment and silent findings by request', () => {
    expect(unseen('2026-12-10T00:00:00.000Z')).toMatchObject({
      id: 'u:501',
      projectKey: 'HR',
      kind: 'unseen_reply',
      status: 'open',
      verdict: 'likely',
    });
    const row = silentFinding({
      issueKey: 'HR-12',
      result: silent('2026-12-01T00:00:00.000Z'),
      now: '2026-12-10T00:00:00.000Z',
      previous: null,
    });
    expect(row).toMatchObject({
      id: 's:HR-12',
      kind: 'silent_outside',
      contentHash: '2026-12-01T00:00:00.000Z',
    });
  });

  it('reads the project key from issue keys with underscores and digits', () => {
    expect(projectOf('IT_OPS2-7')).toBe('IT_OPS2');
  });

  it('keeps the first creation time when a finding is re-scored', () => {
    const first = unseen('2026-12-01T00:00:00.000Z');
    const again = unseenFinding({
      issueKey: 'HR-12',
      commentId: '501',
      decision,
      authorKind: 'human',
      contentHash: 'h2',
      now: '2026-12-05T00:00:00.000Z',
      previous: first,
    });
    expect(again.createdAt).toBe('2026-12-01T00:00:00.000Z');
    expect(again.updatedAt).toBe('2026-12-05T00:00:00.000Z');
  });

  it('starts a new silent span when the waiting-since time moves', () => {
    const first = silentFinding({
      issueKey: 'HR-12',
      result: silent('2026-12-01T00:00:00.000Z'),
      now: '2026-12-04T00:00:00.000Z',
      previous: null,
    });
    const later = silentFinding({
      issueKey: 'HR-12',
      result: silent('2026-12-08T00:00:00.000Z'),
      now: '2026-12-10T00:00:00.000Z',
      previous: first,
    });
    expect(later.createdAt).toBe('2026-12-10T00:00:00.000Z');
  });

  it('records who acted and when only for a person', () => {
    const row = unseen('2026-12-01T00:00:00.000Z');
    const resent = withStatus(
      row,
      { status: 'resent', actedBy: 'acc-agent', resentCommentId: '777' },
      '2026-12-02T00:00:00.000Z',
    );
    expect(resent).toMatchObject({
      actedBy: 'acc-agent',
      actedAt: '2026-12-02T00:00:00.000Z',
      resentCommentId: '777',
    });
    const cleared = withStatus(
      row,
      { status: 'cleared', clearReason: 'deleted' },
      '2026-12-03T00:00:00.000Z',
    );
    expect(cleared).toMatchObject({ actedBy: null, actedAt: null, clearReason: 'deleted' });
  });

  it('indexes open findings only, as strings and a count', () => {
    const open = unseen('2026-12-01T00:00:00.000Z');
    const done = withStatus(
      open,
      { status: 'dismissed', dismissReason: 'other' },
      '2026-12-02T00:00:00.000Z',
    );
    expect(toProperty([open])).toEqual({ unseen: 'true', silentOutside: 'false', openFindings: 1 });
    expect(toProperty([done])).toEqual({
      unseen: 'false',
      silentOutside: 'false',
      openFindings: 0,
    });
  });
});
