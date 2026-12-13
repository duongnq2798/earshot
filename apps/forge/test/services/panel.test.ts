import { beforeEach, describe, expect, it } from 'vitest';
import { UserError } from '../../src/services/errors';
import { onComment } from '../../src/services/notes';
import { dismiss, getPanel, preview, REPLY_MAX, repost } from '../../src/services/panel';
import { addRequest, COLLEAGUE, comment, type Fakes, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.\nInternal: ticket in https://example.atlassian.net/jira/servicedesk/projects/HR';
const ctx = { issueKey: 'HR-1', accountId: 'acc-agent' };

let f: Fakes;
beforeEach(async () => {
  f = makeFakes();
  addRequest(f, {
    comments: [
      comment('300', 'Looking into it.', {
        author: COLLEAGUE,
        created: '2026-12-09T08:00:00.000+0000',
      }),
      comment('301', NOTE),
    ],
  });
  await onComment({ issueKey: 'HR-1', commentId: '301' }, f.deps);
});

describe('getPanel', () => {
  it('shows open warnings, the customer timeline and the reporter first name', async () => {
    const state = await getPanel(ctx, f.deps);
    if (state.kind !== 'ready') throw new Error('expected a ready panel');
    expect(state.reporterFirstName).toBe('Maria');
    expect(state.unseen.map((u) => u.id)).toEqual(['u:301']);
    expect(state.timeline.entries.length).toBeGreaterThan(0);
  });

  it('shows nothing to a person who cannot see the request', async () => {
    f.hidden.add('HR-1');
    expect(await getPanel(ctx, f.deps)).toEqual({ kind: 'not-a-request' });
  });

  it('catches up on a note whose trigger never arrived', async () => {
    f.requests.get('HR-1')?.comments.push(comment('302', NOTE.replace('password', 'PIN')));
    const state = await getPanel(ctx, f.deps);
    if (state.kind !== 'ready') throw new Error('expected a ready panel');
    expect(state.unseen.map((u) => u.id).sort()).toEqual(['u:301', 'u:302']);
  });

  it('clears a warning whose note was made public while no trigger arrived', async () => {
    const raw = f.requests.get('HR-1');
    const note = raw?.comments.find((c) => c.id === '301');
    if (note) note.jsdPublic = true;
    const state = await getPanel(ctx, f.deps);
    if (state.kind !== 'ready') throw new Error('expected a ready panel');
    expect(state.unseen).toEqual([]);
  });

  it('keeps a warning whose note the viewer cannot see in their copy of the request', async () => {
    const raw = f.requests.get('HR-1');
    if (raw) raw.comments = raw.comments.filter((c) => c.id !== '301');
    const state = await getPanel(ctx, f.deps);
    if (state.kind !== 'ready') throw new Error('expected a ready panel');
    expect(f.findings.rows.get('u:301')?.status).toBe('open');
  });
});

describe('demo requests', () => {
  it('tells the panel when the request is demo data with simulated ages', async () => {
    const raw = f.requests.get('HR-1');
    if (!raw) throw new Error('no request');
    raw.issue = {
      ...raw.issue,
      properties: { 'earshot-demo': { shiftDays: 2, before: '2026-12-10T00:00:00.000Z' } },
    };
    expect(await getPanel(ctx, f.deps)).toMatchObject({ kind: 'ready', demo: true });
  });

  it('says nothing about demo data on a real request', async () => {
    expect(await getPanel(ctx, f.deps)).toMatchObject({ kind: 'ready', demo: false });
  });
});

describe('preview', () => {
  it('drops team lines and internal links from the draft reply', async () => {
    const draft = await preview(ctx, 'u:301', f.deps);
    expect(draft.text).not.toContain('atlassian.net');
    expect(draft.removed.length).toBeGreaterThan(0);
  });

  it('refuses a finding from another request', async () => {
    await expect(preview({ ...ctx, issueKey: 'HR-1' }, 'u:999', f.deps)).rejects.toBeInstanceOf(
      UserError,
    );
  });

  it('says the reply was already posted when the warning was resent', async () => {
    await repost(ctx, 'u:301', 'Hi Maria', f.deps);
    await expect(preview(ctx, 'u:301', f.deps)).rejects.toThrow(
      'This reply was already posted to the customer.',
    );
  });
});

describe('repost', () => {
  it('posts once as the agent and marks the warning as resent', async () => {
    const result = await repost(ctx, 'u:301', '  Hi Maria, your password is reset.  ', f.deps);
    expect(result.already).toBe(false);
    expect(f.posted).toEqual([{ issueKey: 'HR-1', text: 'Hi Maria, your password is reset.' }]);
    expect(f.findings.rows.get('u:301')).toMatchObject({
      status: 'resent',
      actedBy: 'acc-agent',
      resentCommentId: result.commentId,
    });
  });

  it('does not post twice when the button is pressed again', async () => {
    const first = await repost(ctx, 'u:301', 'Hi Maria', f.deps);
    const second = await repost(ctx, 'u:301', 'Hi Maria', f.deps);
    expect(second).toEqual({ commentId: first.commentId, already: true });
    expect(f.posted).toHaveLength(1);
  });

  it('posts once when two presses arrive at the same time', async () => {
    const results = await Promise.all([
      repost(ctx, 'u:301', 'Hi Maria', f.deps),
      repost(ctx, 'u:301', 'Hi Maria', f.deps),
    ]);
    expect(f.posted).toHaveLength(1);
    expect(results.filter((r) => r.already)).toHaveLength(1);
  });

  it('puts the warning back when posting fails, so the agent can try again', async () => {
    f.deps.poster.postPublic = async () => {
      throw new Error('Jira refused');
    };
    await expect(repost(ctx, 'u:301', 'Hi Maria', f.deps)).rejects.toThrow('Jira refused');
    expect(f.findings.rows.get('u:301')?.status).toBe('open');
  });

  it('refuses an empty or oversized reply before posting anything', async () => {
    await expect(repost(ctx, 'u:301', '   ', f.deps)).rejects.toThrow('Write the reply');
    await expect(repost(ctx, 'u:301', 'x'.repeat(REPLY_MAX + 1), f.deps)).rejects.toThrow(
      'too long',
    );
    expect(f.posted).toEqual([]);
  });

  it('refuses a person who cannot see the request', async () => {
    f.hidden.add('HR-1');
    await expect(repost(ctx, 'u:301', 'Hi Maria', f.deps)).rejects.toThrow('cannot see');
    expect(f.posted).toEqual([]);
  });

  it('refuses a dismissed warning', async () => {
    await dismiss(ctx, 'u:301', 'to_colleague', f.deps);
    await expect(repost(ctx, 'u:301', 'Hi Maria', f.deps)).rejects.toThrow('no longer open');
  });
});

describe('dismiss', () => {
  it('needs one of the known reasons', async () => {
    await expect(dismiss(ctx, 'u:301', 'because', f.deps)).rejects.toThrow('Choose why');
  });

  it('records the reason and who dismissed it', async () => {
    await dismiss(ctx, 'u:301', 'quotes_customer', f.deps);
    expect(f.findings.rows.get('u:301')).toMatchObject({
      status: 'dismissed',
      dismissReason: 'quotes_customer',
      actedBy: 'acc-agent',
    });
    expect(f.properties.get('HR-1')?.unseen).toBe('false');
  });
});
