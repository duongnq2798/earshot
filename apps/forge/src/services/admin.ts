import {
  type GlobalSettings,
  GlobalSettingsSchema,
  type Health,
  PROJECT_KEY_RE,
  type ProjectSettings,
  ProjectSettingsSchema,
} from '../domain/settings';
import type { Deps, ServiceProject } from '../ports';
import { UserError } from './errors';

export interface AdminState {
  projects: ServiceProject[];
  global: GlobalSettings;
  health: {
    day: string;
    llmCalls: number;
    lastRulesOnly: Health['lastRulesOnly'];
  };
}

export async function getAdmin(deps: Deps): Promise<AdminState> {
  const day = deps.clock.now().slice(0, 10);
  const [projects, global, health, llmCalls] = await Promise.all([
    deps.projects.serviceProjects(),
    deps.settings.global(),
    deps.settings.health(),
    deps.usage.count(day),
  ]);
  return { projects, global, health: { day, llmCalls, lastRulesOnly: health.lastRulesOnly } };
}

function projectKey(value: unknown): string {
  if (typeof value !== 'string' || !PROJECT_KEY_RE.test(value)) {
    throw new UserError('Choose a service project.');
  }
  return value;
}

export async function getProjectSettings(key: unknown, deps: Deps): Promise<ProjectSettings> {
  return deps.settings.project(projectKey(key));
}

export async function saveProjectSettings(
  key: unknown,
  value: unknown,
  deps: Deps,
): Promise<ProjectSettings> {
  const parsed = ProjectSettingsSchema.safeParse(value);
  if (!parsed.success) {
    throw new UserError('Working days must be 1 to 30 and internal events 1 to 50.');
  }
  await deps.settings.saveProject(projectKey(key), parsed.data);
  return parsed.data;
}

export async function saveGlobalSettings(value: unknown, deps: Deps): Promise<GlobalSettings> {
  const parsed = GlobalSettingsSchema.safeParse(value);
  if (!parsed.success) throw new UserError('The daily cap must be a whole number from 0 to 5000.');
  await deps.settings.saveGlobal(parsed.data);
  return parsed.data;
}
