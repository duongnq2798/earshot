import { beforeEach, describe, expect, it } from 'vitest';
import { listBlindSpots, windowOf } from '../../src/services/blindspots';
import { onComment } from '../../src/services/notes';
import { addRequest, comment, type Fakes, issue, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';

let f: Fakes;
beforeEach(async () => {
  f = makeFakes();
  addRequest(f, { issue: issue('HR-1'), comments: [comment('401', NOTE)] });
  addRequest(f, {
    issue: issue('HR-2', { status: { name: 'Resolved', statusCategory: { key: 'done' } } }),
    comments: [comment('402', NOTE)],
  });
  addRequest(f, { issue: issue('HR-3'), comments: [comment('403', NOTE)] });
  f.clock.now = '2026-12-09T10:00:00.000Z';
  await onComment({ issueKey: 'HR-1', commentId: '401' }, f.deps);
  f.clock.now = '2026-12-09T09:00:00.000Z';
  await onComment({ issueKey: 'HR-2', commentId: '402' }, f.deps);
  await onComment({ issueKey: 'HR-3', commentId: '403' }, f.deps);
  f.clock.now = '2026-12-10T12:00:00.000Z';
});

describe('listBlindSpots', () => {
  it('lists resolved requests first, then the newest', async () => {
    const result = await listBlindSpots('HR', 30, f.deps);
    expect(result.unseen.map((r) => r.issueKey)).toEqual(['HR-2', 'HR-1', 'HR-3']);
    expect(result.unseen[0]).toMatchObject({
      done: true,
      ageDays: 1,
      summary: 'Laptop will not start',
    });
  });

  it('lists only requests the calling user can see', async () => {
    f.hidden.add('HR-3');
    const result = await listBlindSpots('HR', 30, f.deps);
    expect(result.unseen.map((r) => r.issueKey)).not.toContain('HR-3');
  });

  it('tells the page when the project is the Earshot demo, whose ages are simulated', async () => {
    expect((await listBlindSpots('HR', 7, f.deps)).demo).toBe(false);
    f.settings.demo = {
      projectKey: 'HR',
      projectCreated: true,
      desk: null,
      organizations: {},
      people: true,
      requests: {},
      startedAt: '2026-12-09T00:00:00.000Z',
      finishedAt: '2026-12-09T00:05:00.000Z',
    };
    expect((await listBlindSpots('HR', 7, f.deps)).demo).toBe(true);
  });

  it('accepts only the 7, 30 and 90 day windows', () => {
    expect(windowOf(7)).toBe(7);
    expect(windowOf(90)).toBe(90);
    expect(windowOf(365)).toBe(30);
    expect(windowOf('7')).toBe(30);
  });

  it('leaves out findings older than the window', async () => {
    f.clock.now = '2026-12-20T12:00:00.000Z';
    expect((await listBlindSpots('HR', 7, f.deps)).unseen).toEqual([]);
  });
});
