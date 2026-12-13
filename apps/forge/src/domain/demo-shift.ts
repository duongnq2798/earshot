import { z } from 'zod';
import type { RequestSnapshot } from './jsm-map';

/**
 * Jira cannot backdate a comment, so a demo request carries this issue property instead
 * (spec §13): everything that happened before `before` is shown `shiftDays` earlier. Real
 * requests never have it, and anything posted after the demo was loaded keeps its real time.
 */
export const DEMO_PROPERTY_KEY = 'earshot-demo';
export const DEMO_SHIFT_MAX = 30;

export interface DemoMark {
  shiftDays: number;
  before: string;
}

const DemoMarkSchema = z.object({
  shiftDays: z.number().int().min(0).max(DEMO_SHIFT_MAX),
  before: z.iso.datetime({ offset: true }),
});

export function readDemoMark(value: unknown): DemoMark | null {
  const parsed = DemoMarkSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const DAY_MS = 86_400_000;

export function shiftSnapshot(snapshot: RequestSnapshot, mark: DemoMark): RequestSnapshot {
  const before = Date.parse(mark.before);
  const move = (iso: string) => {
    const at = Date.parse(iso);
    return Number.isNaN(at) || at >= before
      ? iso
      : new Date(at - mark.shiftDays * DAY_MS).toISOString();
  };
  return {
    ...snapshot,
    demo: mark,
    resolvedAt: snapshot.resolvedAt === null ? null : move(snapshot.resolvedAt),
    events: snapshot.events.map((e) => ({ ...e, at: move(e.at) })),
    comments: snapshot.comments.map((c) => ({
      ...c,
      created: move(c.created),
      updated: move(c.updated),
    })),
  };
}
