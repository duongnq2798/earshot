import { detectSilent } from '@earshot/engine';
import { type FindingRow, silentFinding, silentId, withStatus } from '../domain/finding';
import type { RequestSnapshot } from '../domain/jsm-map';
import type { Deps } from '../ports';
import { saveAndSync } from './findings';

/**
 * Busy inside, silent outside (spec §8.2) for one request. A dismissed flag stays dismissed until
 * the customer writes again (a new waiting-since time).
 */
export async function refreshSilent(
  snapshot: RequestSnapshot,
  deps: Deps,
): Promise<FindingRow | null> {
  const settings = await deps.settings.project(snapshot.projectKey);
  const now = deps.clock.now();
  const result = detectSilent(snapshot.events, snapshot.done, now, settings.silent);
  const previous = await deps.findings.get(silentId(snapshot.issueKey));
  if (result.flagged) {
    const sameSpan = previous?.contentHash === result.since;
    if (previous && sameSpan && previous.status === 'dismissed') return previous;
    if (previous && sameSpan && previous.status === 'open' && previous.evidence === result.text) {
      return previous;
    }
    const row = silentFinding({ issueKey: snapshot.issueKey, result, now, previous });
    await saveAndSync(row, snapshot.issueId, deps);
    return row;
  }
  if (previous?.status === 'open') {
    await saveAndSync(
      withStatus(previous, { status: 'cleared', clearReason: 'not_silent' }, now),
      snapshot.issueId,
      deps,
    );
  }
  return null;
}
