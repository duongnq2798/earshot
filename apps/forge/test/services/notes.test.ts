import { EVIDENCE_MAX } from '@earshot/engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { unseenId } from '../../src/domain/finding';
import { onComment, onCommentRemoved, onResolved } from '../../src/services/notes';
import { addRequest, COLLEAGUE, CUSTOMER, comment, type Fakes, issue, makeFakes } from '../fakes';

export const FINDING_TEXT =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';
export const BORDERLINE_TEXT = 'Hi Maria, your laptop is ready.';
export const TEAM_TEXT = 'Checked the logs, disk is failing. Ordering a replacement.';

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
});

describe('onComment', () => {
  it('saves a finding, indexes the request and tells open panels', async () => {
    addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    expect(await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps)).toBe('finding');
    expect(f.findings.rows.get('u:101')).toMatchObject({
      status: 'open',
      verdict: 'likely',
      mode: 'hybrid',
    });
    expect(f.properties.get('HR-1')).toEqual({
      unseen: 'true',
      silentOutside: 'false',
      openFindings: 1,
    });
    expect(f.published).toContainEqual({ issueId: '10001', findingId: 'u:101' });
  });

  it('keeps note text out of the finding beyond the evidence quote', async () => {
    addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    const row = f.findings.rows.get('u:101');
    expect(row?.evidence.length).toBeLessThanOrEqual(EVIDENCE_MAX);
    expect(JSON.stringify(f.published)).not.toContain('password');
  });

  it('queues borderline notes for the language model', async () => {
    addRequest(f, { comments: [comment('102', BORDERLINE_TEXT)] });
    expect(await onComment({ issueKey: 'HR-1', commentId: '102' }, f.deps)).toBe('queued');
    expect(f.queued).toEqual([{ issueKey: 'HR-1', commentId: '102' }]);
  });

  it('decides on rules alone when the language model is switched off, and says so', async () => {
    f.settings.global = { llmEnabled: false, dailyCap: 200 };
    addRequest(f, { comments: [comment('102', BORDERLINE_TEXT)] });
    expect(await onComment({ issueKey: 'HR-1', commentId: '102' }, f.deps)).toBe('dropped');
    expect(f.queued).toEqual([]);
    expect(f.settings.health.lastRulesOnly).toEqual({ why: 'off', at: f.clock.now });
  });

  it('ignores team notes, public replies and customer comments', async () => {
    addRequest(f, {
      comments: [
        comment('103', TEAM_TEXT, { author: COLLEAGUE }),
        comment('104', FINDING_TEXT, { isPublic: true }),
        comment('105', 'Any news?', { author: CUSTOMER, isPublic: true }),
      ],
    });
    expect(await onComment({ issueKey: 'HR-1', commentId: '103' }, f.deps)).toBe('dropped');
    expect(await onComment({ issueKey: 'HR-1', commentId: '104' }, f.deps)).toBe('public');
    expect(await onComment({ issueKey: 'HR-1', commentId: '105' }, f.deps)).toBe('public');
    expect(f.findings.rows.size).toBe(0);
  });

  it('does nothing for an issue that is not a service request', async () => {
    expect(await onComment({ issueKey: 'DEV-9', commentId: '1' }, f.deps)).toBe('not-a-request');
  });

  it('clears the warning when the note is made public', async () => {
    const raw = addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    raw.comments[0] = { ...raw.comments[0], jsdPublic: true } as (typeof raw.comments)[0];
    expect(await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps)).toBe('cleared');
    expect(f.findings.rows.get('u:101')).toMatchObject({
      status: 'cleared',
      clearReason: 'made_public',
    });
    expect(f.properties.get('HR-1')?.unseen).toBe('false');
  });

  it('does not reopen a dismissed note that did not change', async () => {
    addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    const row = f.findings.rows.get('u:101');
    if (row) f.findings.rows.set('u:101', { ...row, status: 'dismissed', dismissReason: 'other' });
    expect(await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps)).toBe('unchanged');
    expect(f.findings.rows.get('u:101')?.status).toBe('dismissed');
  });

  it('keeps a resent warning closed when its note is edited afterwards', async () => {
    const raw = addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    const row = f.findings.rows.get('u:101');
    if (row) {
      f.findings.rows.set('u:101', {
        ...row,
        status: 'resent',
        resentCommentId: '900',
        actedBy: 'acc-agent',
      });
    }
    raw.comments[0] = comment('101', FINDING_TEXT.replace('password', 'PIN'));
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    expect(f.findings.rows.get('u:101')).toMatchObject({
      status: 'resent',
      resentCommentId: '900',
      actedBy: 'acc-agent',
    });
  });
});

describe('onCommentRemoved', () => {
  it('clears the warning of a deleted note even when the event has no issue', async () => {
    const raw = addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    raw.comments.length = 0;
    expect(await onCommentRemoved({ issueKey: null, commentId: '101' }, f.deps)).toBe('cleared');
    expect(f.findings.rows.get(unseenId('101'))).toMatchObject({ clearReason: 'deleted' });
  });

  it('ignores a deleted comment Earshot never saw', async () => {
    expect(await onCommentRemoved({ issueKey: null, commentId: '999' }, f.deps)).toBe('not-found');
  });
});

describe('onResolved', () => {
  it('re-scores notes posted just before the request was resolved', async () => {
    f.settings.global = { llmEnabled: false, dailyCap: 200 };
    addRequest(f, {
      issue: issue('HR-1', {
        status: { name: 'Resolved', statusCategory: { key: 'done' } },
        resolutiondate: '2026-12-09T09:04:00.000+0000',
      }),
      comments: [comment('102', BORDERLINE_TEXT, { created: '2026-12-09T09:00:00.000+0000' })],
    });
    expect(await onResolved('HR-1', f.deps)).toBe(1);
    expect(f.findings.rows.get('u:102')).toMatchObject({ status: 'open', verdict: 'likely' });
  });

  it('leaves older notes alone', async () => {
    addRequest(f, {
      issue: issue('HR-1', {
        status: { name: 'Resolved', statusCategory: { key: 'done' } },
        resolutiondate: '2026-12-09T12:00:00.000+0000',
      }),
      comments: [comment('102', BORDERLINE_TEXT, { created: '2026-12-09T09:00:00.000+0000' })],
    });
    expect(await onResolved('HR-1', f.deps)).toBe(0);
  });
});
