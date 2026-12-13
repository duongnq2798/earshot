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
      'read:servicedesk-request',
      'write:servicedesk-request',
      'manage:servicedesk-customer',
      // Create project and Delete project need manage:jira-configuration (Jira REST docs);
      // manage:jira-project answered 401 "scope does not match" live (p3 decisions row 11).
      'manage:jira-configuration',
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

  it('gives the agent every action, and the skill only actions the manifest declares', () => {
    const modules = manifest.modules as unknown as Record<string, Record<string, unknown>[]>;
    const actions = (modules.action ?? []).map((a) => a.key as string);
    expect(actions).toEqual([
      'get-customer-view',
      'explain-notification',
      'list-unseen-replies',
      'list-silent-requests',
      'what-was-customer-told',
      'repost-as-reply',
    ]);
    const writes = (modules.action ?? []).filter((a) => a.actionVerb !== 'GET').map((a) => a.key);
    expect(writes).toEqual(['repost-as-reply']);
    const agent = modules['rovo:agent']?.[0] as {
      actions: string[];
      skills: string[];
      prompt: string;
    };
    expect(agent.actions).toEqual(actions);
    const skill = modules['rovo:skill']?.[0] as {
      key: string;
      source: { dir: string };
      dependencies: { tools: string[] };
    };
    expect(agent.skills).toEqual([skill.key]);
    const text = readFileSync(new URL(`../${skill.source.dir}/SKILL.md`, import.meta.url), 'utf8');
    const allowed = text.match(/^allowed-tools: (.+)$/m)?.[1]?.split(' ') ?? [];
    expect(allowed).toEqual(skill.dependencies.tools);
    expect(allowed.filter((tool) => !actions.includes(tool))).toEqual([]);
    expect(text).toMatch(new RegExp(`^name: ${skill.key}$`, 'm'));
  });

  it('declares the Rovo app tag and keeps every function key within 23 characters', () => {
    const app = manifest.app as unknown as {
      rovo?: { tag?: string; description?: string; keywords?: string[] };
    };
    expect((app.rovo?.keywords ?? []).join('').length).toBeLessThanOrEqual(50);
    expect(app.rovo?.tag).toBe('earshot');
    expect(app.rovo?.description?.length).toBeLessThanOrEqual(100);
    const long = (manifest.modules.function ?? []).map((f) => f.key).filter((k) => k.length > 23);
    expect(long).toEqual([]);
  });

  it('tells the agent to say expected, never delivered, and to leave decisions to people', () => {
    const modules = manifest.modules as unknown as Record<string, { prompt?: string }[]>;
    const prompt = modules['rovo:agent']?.[0]?.prompt ?? '';
    expect(prompt).toContain('Say "expected", never "delivered"');
    expect(prompt).toContain('Do not judge');
    expect(prompt).toContain('Leave decisions to people');
    expect(prompt).toContain('never guess a comment ID');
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
