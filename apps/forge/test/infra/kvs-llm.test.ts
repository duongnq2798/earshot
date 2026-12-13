import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROJECT_SETTINGS } from '../../src/domain/settings';
import { type KeyValue, KvsSettings } from '../../src/infra/kvs';
import { chooseModel, FALLBACK_MODEL, ForgeLlm } from '../../src/infra/llm';

// The Forge packages need the Forge runtime when they load; tests replace them.
const llm = vi.hoisted(() => ({ chat: vi.fn(), list: vi.fn() }));
vi.mock('@forge/kvs', () => ({ kvs: {} }));
vi.mock('@forge/llm', () => llm);

const memory = (): KeyValue & { data: Map<string, unknown> } => {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => {
      data.set(key, value);
    },
    delete: async (key) => {
      data.delete(key);
    },
  };
};

describe('KvsSettings', () => {
  it('stores settings per project under their own key', async () => {
    const store = memory();
    const settings = new KvsSettings(store);
    const custom = {
      ...DEFAULT_PROJECT_SETTINGS,
      silent: { minWorkingDays: 4, minInternalEvents: 2 },
    };
    await settings.saveProject('HR', custom);
    expect(store.data.has('settings:project:HR')).toBe(true);
    expect(await settings.project('HR')).toEqual(custom);
    expect(await settings.project('IT')).toEqual(DEFAULT_PROJECT_SETTINGS);
  });

  it('keeps the demo record and the demo customers under their own keys', async () => {
    const store = memory();
    const settings = new KvsSettings(store);
    const state = {
      projectKey: 'FERN',
      projectCreated: true,
      desk: null,
      organizations: { 'Kestrel Logistics': '101' },
      people: false,
      requests: {},
      startedAt: '2026-12-13T00:00:00.000Z',
      finishedAt: null,
    };
    await settings.saveDemo(state);
    await settings.saveDemoCustomers({ 'dana.whitfield@example.com': 'acc-dana' });
    expect(await settings.demo()).toEqual(state);
    await settings.saveDemo(null);
    expect(store.data.has('demo:state')).toBe(false);
    expect(await settings.demo()).toBeNull();
    expect(await settings.demoCustomers()).toEqual({ 'dana.whitfield@example.com': 'acc-dana' });
  });

  it('reads a broken demo record as no demo, so setup can start again', async () => {
    const store = memory();
    store.data.set('demo:state', { projectKey: 'FERN' });
    expect(await new KvsSettings(store).demo()).toBeNull();
  });

  it('reads a corrupted stored value as the defaults', async () => {
    const store = memory();
    store.data.set('settings:global', { llmEnabled: 'yes' });
    expect(await new KvsSettings(store).global()).toEqual({ llmEnabled: true, dailyCap: 200 });
  });
});

describe('chooseModel', () => {
  it('picks the newest active Haiku, comparing versions as numbers', () => {
    expect(
      chooseModel([
        { model: 'claude-haiku-4-5-20251001', status: 'ACTIVE' },
        { model: 'claude-haiku-10', status: 'active' },
        { model: 'claude-haiku-12', status: 'deprecated' },
        { model: 'claude-sonnet-5-5', status: 'active' },
      ]),
    ).toBe('claude-haiku-10');
  });

  it('falls back when no Haiku is active', () => {
    expect(chooseModel([{ model: 'claude-opus-5-5', status: 'active' }])).toBe(FALLBACK_MODEL);
  });
});

describe('ForgeLlm', () => {
  it('asks the chosen model once per hour for the list and joins text parts', async () => {
    llm.list.mockResolvedValue({ models: [{ model: 'claude-haiku-5-5', status: 'active' }] });
    llm.chat.mockResolvedValue({
      choices: [
        {
          message: {
            content: [
              { type: 'text', text: '{"verdict":' },
              { type: 'text', text: '"customer"}' },
            ],
          },
        },
      ],
    });
    const client = new ForgeLlm();
    const request = { system: 's', user: 'u', maxOutputTokens: 120 };
    expect(await client.complete(request)).toBe('{"verdict":"customer"}');
    await client.complete(request);
    expect(llm.list).toHaveBeenCalledTimes(1);
    expect(llm.chat).toHaveBeenCalledWith({
      model: 'claude-haiku-5-5',
      messages: [
        { role: 'system', content: 's' },
        { role: 'user', content: 'u' },
      ],
      max_completion_tokens: 120,
    });
  });
});
