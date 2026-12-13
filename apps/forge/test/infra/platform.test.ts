import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgeQueue, ForgeRealtime } from '../../src/infra/platform';
import { makeFakes } from '../fakes';

const forge = vi.hoisted(() => ({
  push: vi.fn(),
  publishGlobal: vi.fn(),
  enqueue: vi.fn(),
  run: vi.fn(),
}));
vi.mock('@forge/events', () => ({
  Queue: class {
    push = forge.push;
  },
}));
vi.mock('@forge/realtime', () => ({ publishGlobal: forge.publishGlobal }));
vi.mock('@forge/sql', () => ({
  sql: {},
  migrationRunner: { enqueue: forge.enqueue, run: forge.run },
}));

beforeEach(() => {
  vi.resetModules();
  for (const fn of Object.values(forge)) fn.mockReset();
});

describe('ForgeQueue', () => {
  it('runs one confirm job at a time per request', async () => {
    await new ForgeQueue().pushConfirm({ issueKey: 'HR-1', commentId: '7' });
    expect(forge.push).toHaveBeenCalledWith({
      body: { issueKey: 'HR-1', commentId: '7' },
      concurrency: { key: 'HR-1', limit: 1 },
    });
  });
});

describe('ForgeRealtime', () => {
  it('publishes IDs only and swallows a failed publish', async () => {
    const f = makeFakes();
    forge.publishGlobal.mockRejectedValueOnce(new Error('down'));
    await new ForgeRealtime(f.deps.log).publish({ issueId: '1', findingId: 'u:2' });
    expect(forge.publishGlobal).toHaveBeenCalledWith('earshot-findings', {
      issueId: '1',
      findingId: 'u:2',
    });
    expect(f.logs).toEqual([
      { level: 'warn', message: 'realtime publish failed', data: { error: 'Error' } },
    ]);
  });
});

describe('ensureSchema', () => {
  it('runs migrations once, and again after a failure', async () => {
    const { ensureSchema } = await import('../../src/infra/forge-sql');
    forge.run.mockRejectedValueOnce(new Error('busy')).mockResolvedValue([]);
    await expect(ensureSchema()).rejects.toThrow('busy');
    await ensureSchema();
    await ensureSchema();
    expect(forge.run).toHaveBeenCalledTimes(2);
  });
});
