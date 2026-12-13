import { kvs } from '@forge/kvs';
import { type DemoState, readDemoCustomers, readDemoState } from '../domain/demo-state';
import {
  type GlobalSettings,
  type Health,
  type ProjectSettings,
  readGlobalSettings,
  readHealth,
  readProjectSettings,
} from '../domain/settings';
import { KVS_KEYS } from '../keys';
import type { SettingsPort } from '../ports';

/** A key-value store with the calls Earshot uses; @forge/kvs in production. */
export interface KeyValue {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

export const forgeKeyValue: KeyValue = {
  get: (key) => kvs.get(key),
  set: async (key, value) => {
    await kvs.set(key, value as never);
  },
  delete: async (key) => {
    await kvs.delete(key);
  },
};

export class KvsSettings implements SettingsPort {
  constructor(private readonly store: KeyValue) {}

  async project(projectKey: string): Promise<ProjectSettings> {
    return readProjectSettings(await this.store.get(KVS_KEYS.project(projectKey)));
  }

  async saveProject(projectKey: string, settings: ProjectSettings): Promise<void> {
    await this.store.set(KVS_KEYS.project(projectKey), settings);
  }

  async global(): Promise<GlobalSettings> {
    return readGlobalSettings(await this.store.get(KVS_KEYS.global));
  }

  async saveGlobal(settings: GlobalSettings): Promise<void> {
    await this.store.set(KVS_KEYS.global, settings);
  }

  async health(): Promise<Health> {
    return readHealth(await this.store.get(KVS_KEYS.health));
  }

  async saveHealth(health: Health): Promise<void> {
    await this.store.set(KVS_KEYS.health, health);
  }

  async demo(): Promise<DemoState | null> {
    return readDemoState(await this.store.get(KVS_KEYS.demo));
  }

  async saveDemo(state: DemoState | null): Promise<void> {
    if (state === null) await this.store.delete(KVS_KEYS.demo);
    else await this.store.set(KVS_KEYS.demo, state);
  }

  async demoCustomers(): Promise<Record<string, string>> {
    return readDemoCustomers(await this.store.get(KVS_KEYS.demoCustomers));
  }

  async saveDemoCustomers(customers: Record<string, string>): Promise<void> {
    await this.store.set(KVS_KEYS.demoCustomers, customers);
  }
}
