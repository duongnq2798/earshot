import { beforeEach, describe, expect, it } from 'vitest';
import { adminCalls, panelCalls, queueCalls } from '../../src/handlers/resolvers';
import { GENERIC_ERROR } from '../../src/handlers/respond';
import { onComment } from '../../src/services/notes';
import { addRequest, comment, type Fakes, issue, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';
const panelContext = (key: string) => ({
  accountId: 'acc-agent',
  extension: { issue: { id: '10001', key } },
});

let f: Fakes;
beforeEach(async () => {
  f = makeFakes();
  addRequest(f, { comments: [comment('101', NOTE)] });
  addRequest(f, { issue: issue('HR-2'), comments: [comment('102', NOTE)] });
  await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
  await onComment({ issueKey: 'HR-2', commentId: '102' }, f.deps);
});

describe('panel resolver', () => {
  it('takes the request from the Forge context, never from the payload', async () => {
    const calls = panelCalls(() => f.deps);
    const reply = await calls.repost?.({
      payload: { findingId: 'u:102', text: 'Hi Maria', issueKey: 'HR-2' },
      context: panelContext('HR-1'),
    });
    expect(reply).toEqual({
      ok: false,
      error: 'This warning is no longer open. Refresh the panel.',
    });
    expect(f.posted).toEqual([]);
  });

  it('answers a missing context with a safe message', async () => {
    const reply = await panelCalls(() => f.deps).getPanel?.({ payload: {}, context: {} });
    expect(reply).toEqual({ ok: false, error: 'Open Earshot from a Jira request.' });
  });

  it('hides unexpected errors behind a generic message and logs only the error name', async () => {
    f.deps.requests.load = async () => {
      throw new TypeError('secret note text');
    };
    const reply = await panelCalls(() => f.deps).getPanel?.({
      payload: {},
      context: panelContext('HR-1'),
    });
    expect(reply).toEqual({ ok: false, error: GENERIC_ERROR });
    expect(f.logs.at(-1)).toEqual({
      level: 'warn',
      message: 'panel read failed',
      data: { error: 'TypeError' },
    });
  });
});

describe('queue resolver', () => {
  it('lists the project from the context', async () => {
    const reply = (await queueCalls(() => f.deps).list?.({
      payload: { days: 7 },
      context: { accountId: 'acc-agent', extension: { project: { key: 'HR' } } },
    })) as { ok: true; data: { days: number; unseen: unknown[] } };
    expect(reply.ok).toBe(true);
    expect(reply.data.days).toBe(7);
    expect(reply.data.unseen).toHaveLength(2);
  });
});

describe('admin resolver', () => {
  it('rejects bad settings with the reason', async () => {
    const reply = await adminCalls(() => f.deps).saveGlobalSettings?.({
      payload: { settings: { llmEnabled: true, dailyCap: 'lots' } },
      context: { accountId: 'acc-admin' },
    });
    expect(reply).toEqual({
      ok: false,
      error: 'The daily cap must be a whole number from 0 to 5000.',
    });
  });
});

describe('admin demo calls', () => {
  it('sets up the demo with the caller from the Forge context as project lead', async () => {
    const calls = adminCalls(() => f.deps);
    const reply = await calls.demoStep?.({
      payload: { accountId: 'acc-other' },
      context: { accountId: 'acc-admin' },
    });
    expect(reply).toMatchObject({ ok: true, data: { phase: 'loading', projectKey: 'FERN' } });
    expect(f.demo.calls).toEqual(['projectExists', 'createProject']);
  });

  it('removes the demo only with the confirmation the page sends', async () => {
    const calls = adminCalls(() => f.deps);
    await calls.demoStep?.({ payload: {}, context: { accountId: 'acc-admin' } });
    const refused = await calls.removeDemo?.({ payload: {}, context: { accountId: 'acc-admin' } });
    expect(refused).toEqual({ ok: false, error: 'Type FERN to confirm.' });
    const removed = await calls.removeDemo?.({
      payload: { confirm: 'FERN' },
      context: { accountId: 'acc-admin' },
    });
    expect(removed).toMatchObject({ ok: true, data: { phase: 'none' } });
  });

  it('answers the demo status', async () => {
    const reply = await adminCalls(() => f.deps).demoStatus?.({
      payload: {},
      context: { accountId: 'acc-admin' },
    });
    expect(reply).toMatchObject({ ok: true, data: { phase: 'none', total: 40 } });
  });
});

describe('admin resolver access', () => {
  it('refuses every admin call from a person who is not a Jira admin', async () => {
    f.deps.projects.isAdmin = async () => false;
    const calls = adminCalls(() => f.deps);
    const reply = await calls.saveGlobalSettings?.({
      payload: { settings: { llmEnabled: true, dailyCap: 5000 } },
      context: { accountId: 'acc-agent' },
    });
    expect(reply).toEqual({ ok: false, error: 'Only Jira admins can change Earshot settings.' });
    const read = await calls.getAdmin?.({ payload: {}, context: {} });
    expect(read).toEqual({ ok: false, error: 'Only Jira admins can change Earshot settings.' });
  });
});
