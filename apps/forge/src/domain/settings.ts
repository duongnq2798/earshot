import {
  JSM_DEFAULT_SETTINGS,
  type NotificationSettings,
  SILENT_DEFAULTS,
  type SilentSettings,
} from '@earshot/engine';
import { z } from 'zod';

/** Per project: mirrors Project settings > Customer notifications, plus silent-outside N and M. */
export interface ProjectSettings {
  notifications: NotificationSettings;
  silent: SilentSettings;
}

/** Per install: the language model switch and its daily call cap (spec §4.5). */
export interface GlobalSettings {
  llmEnabled: boolean;
  dailyCap: number;
}

export type RulesOnlyWhy = 'off' | 'cap' | 'error' | 'invalid';

export interface Health {
  lastRulesOnly: { why: RulesOnlyWhy; at: string } | null;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  notifications: JSM_DEFAULT_SETTINGS,
  silent: SILENT_DEFAULTS,
};
export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = { llmEnabled: true, dailyCap: 200 };
export const DEFAULT_HEALTH: Health = { lastRulesOnly: null };
export const CAP_MAX = 5000;
export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;

export const ProjectSettingsSchema = z.object({
  notifications: z.object({
    requestCreated: z.boolean(),
    publicCommentAdded: z.boolean(),
    publicCommentEdited: z.boolean().nullable(),
    customerVisibleStatusChanged: z.boolean(),
    requestResolved: z.boolean(),
    requestReopened: z.boolean(),
    participantAdded: z.boolean(),
    organizationAdded: z.boolean(),
  }),
  silent: z.object({
    minWorkingDays: z.number().int().min(1).max(30),
    minInternalEvents: z.number().int().min(1).max(50),
  }),
});

export const GlobalSettingsSchema = z.object({
  llmEnabled: z.boolean(),
  dailyCap: z.number().int().min(0).max(CAP_MAX),
});

const HealthSchema = z.object({
  lastRulesOnly: z
    .object({ why: z.enum(['off', 'cap', 'error', 'invalid']), at: z.string() })
    .nullable(),
});

/** Stored values are read leniently: anything that does not parse falls back to the defaults. */
export function readProjectSettings(value: unknown): ProjectSettings {
  const parsed = ProjectSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_PROJECT_SETTINGS;
}

export function readGlobalSettings(value: unknown): GlobalSettings {
  const parsed = GlobalSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_GLOBAL_SETTINGS;
}

export function readHealth(value: unknown): Health {
  const parsed = HealthSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_HEALTH;
}
