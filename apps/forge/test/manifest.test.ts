import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { QUEUES } from '../src/keys';

interface Manifest {
  app: { id: string; runtime: { name: string } };
  permissions: { scopes: string[]; external?: unknown };
  modules: Record<string, { key: string; function?: string; handler?: string; queue?: string }[]>;
  resources: { key: string; path: string }[];
  remotes?: unknown;
  endpoint?: unknown;
  services?: unknown;
}

const manifest = parse(
  readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n'),
) as Manifest;

describe('manifest', () => {
  it('keeps Runs on Atlassian: no egress, no remote, no web trigger, no container', () => {
    expect(manifest.permissions.external).toBeUndefined();
    expect(manifest.remotes).toBeUndefined();
    expect(manifest.endpoint).toBeUndefined();
    expect(manifest.services).toBeUndefined();
    expect(Object.keys(manifest.modules).filter((k) => k.startsWith('webtrigger'))).toEqual([]);
    expect(Object.keys(manifest.modules)).not.toContain('containers');
  });

  it('asks for the minimum scopes', () => {
    expect(manifest.permissions.scopes).toEqual([
      'read:jira-work',
      'write:jira-work',
      'read:jira-user',
      'read:servicedesk-request',
      'write:servicedesk-request',
      'manage:servicedesk-customer',
      'manage:jira-project',
      'storage:app',
    ]);
  });

  it('points every module function at a declared function and the queue at QUEUES', () => {
    const functions = new Set((manifest.modules.function ?? []).map((f) => f.key));
    const used = Object.entries(manifest.modules)
      .filter(([name]) => name !== 'function')
      .flatMap(([, list]) =>
        list.flatMap((m) => {
          const resolver = (m as { resolver?: { function: string } }).resolver?.function;
          return [m.function, resolver].filter((f): f is string => typeof f === 'string');
        }),
      );
    expect(used.filter((f) => !functions.has(f))).toEqual([]);
    expect(manifest.modules.consumer?.[0]?.queue).toBe(QUEUES.confirm);
  });

  it('serves every resource from a path that exists', () => {
    for (const resource of manifest.resources) {
      expect(existsSync(new URL(`../${resource.path}`, import.meta.url)), resource.path).toBe(true);
    }
  });

  it('lets the Forge bundler emit: noEmit only on the type-check command', () => {
    const tsconfig = JSON.parse(readFileSync(new URL('../tsconfig.json', import.meta.url), 'utf8'));
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(tsconfig.compilerOptions.noEmit).toBeUndefined();
    expect(pkg.scripts.build).toBe('tsc -p tsconfig.json --noEmit');
  });
});
