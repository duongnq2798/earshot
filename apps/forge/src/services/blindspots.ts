import type { AuthorKind } from '@earshot/engine';
import type { FindingRow } from '../domain/finding';
import { DAY_MS } from '../keys';
import type { Deps } from '../ports';

export const WINDOWS = [7, 30, 90] as const;
export type WindowDays = (typeof WINDOWS)[number];

export interface BlindSpotRow {
  id: string;
  issueKey: string;
  summary: string;
  done: boolean;
  evidence: string;
  reasons: string[];
  authorKind: AuthorKind | null;
  mode: FindingRow['mode'];
  /** Whole days since the finding (unseen) or since the customer last wrote (silent). */
  ageDays: number;
  since: string;
}

export interface BlindSpots {
  days: WindowDays;
  unseen: BlindSpotRow[];
  silent: BlindSpotRow[];
  /** The project is the Earshot demo: its ages are simulated (spec §13). */
  demo: boolean;
}

export const windowOf = (days: unknown): WindowDays => WINDOWS.find((w) => w === days) ?? 30;

/**
 * Customer blind spots for one project (spec §6.3). Only requests the calling user can see are
 * listed: the visibility check runs as that user.
 */
export async function listBlindSpots(
  projectKey: string,
  days: unknown,
  deps: Deps,
): Promise<BlindSpots> {
  const window = windowOf(days);
  const now = Date.parse(deps.clock.now());
  const since = new Date(now - window * DAY_MS).toISOString();
  const rows = await deps.findings.openInProject(projectKey, since);
  const visible = await deps.search.visible([...new Set(rows.map((r) => r.issueKey))]);
  const listed = rows.flatMap((row): BlindSpotRow[] => {
    const issue = visible.get(row.issueKey);
    if (!issue) return [];
    const start =
      row.kind === 'silent_outside' ? (row.contentHash ?? row.createdAt) : row.createdAt;
    return [
      {
        id: row.id,
        issueKey: row.issueKey,
        summary: issue.summary,
        done: issue.done,
        evidence: row.evidence,
        reasons: row.reasons.map((r) => r.text),
        authorKind: row.authorKind,
        mode: row.mode,
        ageDays: Math.max(0, Math.floor((now - Date.parse(start)) / DAY_MS)),
        since: start,
      },
    ];
  });
  const isUnseen = (r: BlindSpotRow) => r.id.startsWith('u:');
  const demo = (await deps.settings.demo())?.projectKey === projectKey;
  return {
    days: window,
    demo,
    // Resolved requests first: the customer may believe the request was closed without an answer.
    unseen: listed
      .filter(isUnseen)
      .sort((a, b) => Number(b.done) - Number(a.done) || b.since.localeCompare(a.since)),
    silent: listed.filter((r) => !isUnseen(r)).sort((a, b) => a.since.localeCompare(b.since)),
  };
}
