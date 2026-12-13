import { describe, expect, it } from 'vitest';
import { contentHash } from '../../src/domain/hash';
import {
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_PROJECT_SETTINGS,
  readGlobalSettings,
  readHealth,
  readProjectSettings,
} from '../../src/domain/settings';

describe('settings', () => {
  it('falls back to the defaults for missing or broken stored values', () => {
    expect(readProjectSettings(undefined)).toEqual(DEFAULT_PROJECT_SETTINGS);
    expect(readProjectSettings({ notifications: 'yes' })).toEqual(DEFAULT_PROJECT_SETTINGS);
    expect(readGlobalSettings({ llmEnabled: true, dailyCap: -1 })).toEqual(DEFAULT_GLOBAL_SETTINGS);
    expect(readHealth(42)).toEqual({ lastRulesOnly: null });
  });

  it('keeps valid stored values', () => {
    expect(readGlobalSettings({ llmEnabled: false, dailyCap: 50 })).toEqual({
      llmEnabled: false,
      dailyCap: 50,
    });
    const custom = {
      ...DEFAULT_PROJECT_SETTINGS,
      silent: { minWorkingDays: 5, minInternalEvents: 1 },
    };
    expect(readProjectSettings(custom)).toEqual(custom);
  });

  it('hashes the same note the same way and a changed note differently', () => {
    expect(contentHash('Hi Maria')).toBe(contentHash('Hi Maria'));
    expect(contentHash('Hi Maria')).not.toBe(contentHash('Hi Maria.'));
    expect(contentHash('x')).toMatch(/^[0-9a-f]{64}$/);
  });
});
