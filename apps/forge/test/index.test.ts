import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

// Forge packages need the Forge runtime when they load; replace each with a stand-in.
vi.mock('@forge/kvs', () => ({ kvs: {} }));
vi.mock('@forge/llm', () => ({ chat: vi.fn(), list: vi.fn() }));
vi.mock('@forge/sql', () => ({ sql: {}, migrationRunner: { enqueue: vi.fn(), run: vi.fn() } }));
vi.mock('@forge/events', () => ({ Queue: class {} }));
vi.mock('@forge/realtime', () => ({ publishGlobal: vi.fn() }));
vi.mock('@forge/api', () => ({ default: {}, route: vi.fn() }));
vi.mock('@forge/resolver', () => ({
  default: class {
    names: string[] = [];
    define(name: string) {
      this.names.push(name);
    }
    getDefinitions() {
      return this.names;
    }
  },
}));

describe('index', () => {
  it('exports every handler the manifest names', async () => {
    const index = (await import('../src/index')) as Record<string, unknown>;
    const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8')) as {
      modules: { function: { handler: string }[] };
    };
    const missing = manifest.modules.function
      .map((f) => f.handler.replace(/^index\./, ''))
      .filter((name) => index[name] === undefined);
    expect(missing).toEqual([]);
  });

  it('defines the resolver calls the front ends invoke', async () => {
    const index = (await import('../src/index')) as Record<string, unknown>;
    expect(index.panelResolver).toEqual(['getPanel', 'preview', 'repost', 'dismiss']);
    expect(index.queueResolver).toEqual(['list']);
    expect(index.adminResolver).toEqual([
      'getAdmin',
      'getProjectSettings',
      'saveProjectSettings',
      'saveGlobalSettings',
      'demoStatus',
      'demoStep',
      'removeDemo',
    ]);
  });
});
