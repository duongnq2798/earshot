import { kvs } from '@forge/kvs';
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

/** A key-value store with the two calls Earshot uses; @forge/kvs in production. */
export interface KeyValue {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export const forgeKeyValue: KeyValue = {
  get: (key) => kvs.get(key),
  set: async (key, value) => {
    await kvs.set(key, value as never);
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
}
