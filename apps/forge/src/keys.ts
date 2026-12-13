/** Names shared by the manifest, the back end and the front ends. */
export const QUEUES = { confirm: 'confirm-queue' } as const;

/** Global Realtime channel; events carry an issue ID and a finding ID only, never note text. */
export const REALTIME_CHANNEL = 'earshot-findings';

/** Issue property indexed for JQL (manifest jira:entityProperty). */
export const PROPERTY_KEY = 'earshot';

export const KVS_KEYS = {
  global: 'settings:global',
  project: (projectKey: string) => `settings:project:${projectKey}`,
  health: 'health',
  demo: 'demo:state',
  demoCustomers: 'demo:customers',
} as const;

export const DAY_MS = 86_400_000;
/** Findings older than this are deleted by the daily sweep (spec §7.4). */
export const RETENTION_DAYS = 180;
/** Open requests the daily sweep re-checks for silent outside. */
export const DAILY_SCAN_LIMIT = 200;
/** Internal notes this recent are re-scored when the panel opens, in case a trigger was missed. */
export const RECONCILE_DAYS = 30;
