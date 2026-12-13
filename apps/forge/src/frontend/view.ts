import type { AuthorKind, Expectation } from '@earshot/engine';
import type { DemoStatus } from '../services/demo';

/** Pure helpers for the UI Kit screens; kept here so they can be tested without Forge. */

export type Tone = 'success' | 'default' | 'moved' | 'removed' | 'inprogress' | 'new';

export const EXPECTATION_LOZENGE: Record<Expectation['label'], { text: string; tone: Tone }> = {
  expected: { text: 'Expected', tone: 'success' },
  no_email: { text: 'No email', tone: 'removed' },
  unknown: { text: 'Unknown', tone: 'moved' },
};

export const DISMISS_OPTIONS = [
  { label: 'Written to a colleague', value: 'to_colleague' },
  { label: 'Quotes the customer', value: 'quotes_customer' },
  { label: 'Other', value: 'other' },
] as const;

export const WINDOW_OPTIONS = [
  { label: 'Last 7 days', value: '7' },
  { label: 'Last 30 days', value: '30' },
  { label: 'Last 90 days', value: '90' },
] as const;

/** The reply shape of every resolver call (handlers/respond.ts). */
export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

export function unwrap<T>(reply: unknown): T {
  const r = reply as Reply<T> | undefined;
  if (!r || typeof r !== 'object' || !('ok' in r)) throw new Error('Earshot did not answer.');
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

export function authorLabel(kind: AuthorKind | null): string | null {
  switch (kind) {
    case 'automation':
      return 'Written by an automation rule';
    case 'agent':
      return 'Written by an AI agent';
    case 'app':
      return 'Written by an app';
    default:
      return null;
  }
}

export function warningTitle(firstName: string): string {
  return `${firstName} won't see this: it's an internal note`;
}

export function ageText(days: number): string {
  if (days <= 0) return 'today';
  return days === 1 ? '1 day' : `${days} days`;
}

/** Realtime payloads arrive as an object or as a JSON string; only the issue ID is read. */
export function liveEventOf(payload: unknown): { issueId: string } | null {
  let value = payload;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const v = value as { issueId?: unknown } | null;
  return v && typeof v.issueId === 'string' ? { issueId: v.issueId } : null;
}

/** Issue IDs in the Forge context may be numbers or strings. */
export const sameIssue = (a: unknown, b: unknown) => a !== undefined && String(a) === String(b);

export type LiveStatus = 'connecting' | 'on' | 'off';

/** A line only when live updates failed, so the agent knows how fresh the panel is. */
export function liveStatusText(status: LiveStatus): string | null {
  return status === 'off' ? 'Live updates are off here. The panel checks every 30 seconds.' : null;
}

/**
 * A key for a DynamicTable built from its row keys. UI Kit keeps the old row order when rows
 * change in place (seen live on the timeline), so a new key draws the table again in order.
 */
export function rowsKey(rows: { key: string }[]): string {
  return rows.map((row) => row.key).join('|');
}

/** Shown wherever demo requests appear (spec §13). */
export const DEMO_NOTE = 'Demo data: ages are simulated.';

export function demoProgressText(status: DemoStatus): string | null {
  if (status.phase === 'none') return null;
  if (status.phase === 'loading') return `Loaded ${status.loaded} of ${status.total} requests.`;
  return `The demo is ready. Open ${status.projectName} (${status.projectKey}), then Queues, then Customer blind spots.`;
}
