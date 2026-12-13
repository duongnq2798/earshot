import { type RawEvent, sortEvents } from './timeline.js';

export interface SilentSettings {
  minWorkingDays: number;
  minInternalEvents: number;
}

export const SILENT_DEFAULTS: SilentSettings = { minWorkingDays: 3, minInternalEvents: 2 };

export interface SilentResult {
  flagged: boolean;
  /** The customer is waiting: their message is the latest customer-visible exchange. */
  waiting: boolean;
  workingDays: number;
  internalNotes: number;
  internalStatusChanges: number;
  /** When the customer last wrote (or raised the request). */
  since: string;
  text: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 3660;

const utcDay = (iso: string) => {
  const d = new Date(iso);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

/** Monday-to-Friday dates after the start date, up to and including the end date (UTC). */
export function workingDaysBetween(fromIso: string, toIso: string): number {
  const start = utcDay(fromIso);
  const end = utcDay(toIso);
  let count = 0;
  for (let day = start + DAY_MS, n = 0; day <= end && n < MAX_DAYS; day += DAY_MS, n += 1) {
    const weekday = new Date(day).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const isSupportUpdate = (e: RawEvent) =>
  e.actor.side === 'support' &&
  ((e.type === 'comment' && e.isPublic) ||
    (e.type === 'status' && e.customerFrom !== e.customerTo));

const isCustomerMessage = (e: RawEvent) =>
  e.actor.side === 'customer' && (e.type === 'created' || (e.type === 'comment' && e.isPublic));

export function detectSilent(
  events: RawEvent[],
  done: boolean,
  now: string,
  settings: SilentSettings = SILENT_DEFAULTS,
): SilentResult {
  const sorted = sortEvents(events);
  const lastUpdate = sorted.findLastIndex(isSupportUpdate);
  const lastCustomer = sorted.findLastIndex(isCustomerMessage);
  // No public reply yet also counts as waiting (spec §8.2), even when support raised the request.
  const waiting = !done && (lastCustomer > lastUpdate || lastUpdate === -1);
  const since = sorted[lastCustomer]?.at ?? sorted[0]?.at ?? now;
  const after = sorted.filter(
    (e) => Date.parse(e.at) > Date.parse(since) && e.actor.side === 'support',
  );
  const internalNotes = after.filter((e) => e.type === 'comment' && !e.isPublic).length;
  const internalStatusChanges = after.filter(
    (e) => e.type === 'status' && e.customerFrom === e.customerTo,
  ).length;
  const workingDays = workingDaysBetween(since, now);
  const flagged =
    waiting &&
    workingDays >= settings.minWorkingDays &&
    internalNotes + internalStatusChanges >= settings.minInternalEvents;
  const text = `${plural(internalNotes, 'internal note')}, ${plural(internalStatusChanges, 'status change')}, 0 customer-visible updates in ${plural(workingDays, 'working day')}`;
  return { flagged, waiting, workingDays, internalNotes, internalStatusChanges, since, text };
}
