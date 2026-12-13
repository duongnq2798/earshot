import { describe, expect, it, vi } from 'vitest';
import { watchIssue } from '../../src/frontend/view';

type Handler = (payload: unknown, error?: Error) => void;

/** A Realtime stand-in whose subscriptions resolve only when the test says so. */
function fakeRealtime() {
  const subs: { handler: Handler; resolve: () => void; unsubscribe: ReturnType<typeof vi.fn> }[] =
    [];
  const subscribe = (_channel: string, handler: Handler) =>
    new Promise<{ unsubscribe: () => void }>((resolve) => {
      const unsubscribe = vi.fn();
      subs.push({ handler, unsubscribe, resolve: () => resolve({ unsubscribe }) });
    });
  return { subs, subscribe };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function only<T>(items: T[]): T {
  const [first] = items;
  if (first === undefined) throw new Error('no subscription');
  return first;
}

describe('watchIssue', () => {
  it('does not subscribe while the request is not known yet', () => {
    const rt = fakeRealtime();
    watchIssue(rt.subscribe, 'c', undefined, { onIssueEvent: vi.fn(), onStatus: vi.fn() });
    expect(rt.subs).toHaveLength(0);
  });

  it('ends a subscription that resolves after its cleanup ran', async () => {
    const rt = fakeRealtime();
    const onStatus = vi.fn();
    const stop = watchIssue(rt.subscribe, 'c', '10001', { onIssueEvent: vi.fn(), onStatus });
    stop();
    only(rt.subs).resolve();
    await flush();
    expect(only(rt.subs).unsubscribe).toHaveBeenCalledTimes(1);
    expect(onStatus).not.toHaveBeenCalledWith('on');
  });

  it('reloads on an event for its own request only, and not after cleanup', async () => {
    const rt = fakeRealtime();
    const onIssueEvent = vi.fn();
    const onStatus = vi.fn();
    const stop = watchIssue(rt.subscribe, 'c', 10001, { onIssueEvent, onStatus });
    only(rt.subs).resolve();
    await flush();
    expect(onStatus).toHaveBeenCalledWith('on');
    only(rt.subs).handler({ issueId: '10002' });
    expect(onIssueEvent).not.toHaveBeenCalled();
    only(rt.subs).handler(JSON.stringify({ issueId: '10001' }));
    expect(onIssueEvent).toHaveBeenCalledTimes(1);
    stop();
    expect(only(rt.subs).unsubscribe).toHaveBeenCalledTimes(1);
    only(rt.subs).handler({ issueId: '10001' });
    expect(onIssueEvent).toHaveBeenCalledTimes(1);
  });

  it('reports live updates off when the subscription fails or errors', async () => {
    const failing = () => Promise.reject(new Error('no'));
    const onStatus = vi.fn();
    watchIssue(failing, 'c', '10001', { onIssueEvent: vi.fn(), onStatus });
    await flush();
    expect(onStatus).toHaveBeenCalledWith('off');

    const rt = fakeRealtime();
    const onStatus2 = vi.fn();
    watchIssue(rt.subscribe, 'c', '10001', { onIssueEvent: vi.fn(), onStatus: onStatus2 });
    only(rt.subs).handler(null, new Error('dropped'));
    expect(onStatus2).toHaveBeenCalledWith('off');
  });
});
