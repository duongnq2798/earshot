import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT_SETTINGS } from '../../src/domain/settings';
import {
  getAdmin,
  getProjectSettings,
  saveGlobalSettings,
  saveProjectSettings,
} from '../../src/services/admin';
import { makeFakes } from '../fakes';

describe('admin', () => {
  it("shows projects, settings and today's language model use", async () => {
    const f = makeFakes();
    f.usage.set('2026-12-10', 12);
    expect(await getAdmin(f.deps)).toEqual({
      projects: [{ key: 'HR', name: 'Human Resources' }],
      global: { llmEnabled: true, dailyCap: 200 },
      health: { day: '2026-12-10', llmCalls: 12, lastRulesOnly: null },
    });
  });

  it('saves valid project settings and refuses out-of-range ones', async () => {
    const f = makeFakes();
    const settings = {
      ...DEFAULT_PROJECT_SETTINGS,
      silent: { minWorkingDays: 5, minInternalEvents: 3 },
    };
    await saveProjectSettings('HR', settings, f.deps);
    expect(await getProjectSettings('HR', f.deps)).toEqual(settings);
    await expect(
      saveProjectSettings(
        'HR',
        { ...settings, silent: { minWorkingDays: 0, minInternalEvents: 3 } },
        f.deps,
      ),
    ).rejects.toThrow('Working days');
  });

  it('refuses a malformed project key', async () => {
    const f = makeFakes();
    await expect(getProjectSettings('hr; drop', f.deps)).rejects.toThrow('service project');
  });

  it('caps the daily language model calls at 5000', async () => {
    const f = makeFakes();
    await expect(saveGlobalSettings({ llmEnabled: true, dailyCap: 5001 }, f.deps)).rejects.toThrow(
      '0 to 5000',
    );
    expect(await saveGlobalSettings({ llmEnabled: false, dailyCap: 0 }, f.deps)).toEqual({
      llmEnabled: false,
      dailyCap: 0,
    });
  });
});
