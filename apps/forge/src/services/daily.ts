import { DAILY_SCAN_LIMIT, DAY_MS, RETENTION_DAYS } from '../keys';
import type { Deps } from '../ports';
import { errorName } from './errors';
import { refreshSilent } from './silent';

/**
 * Scheduled daily: deletes findings and cached model answers past retention (PRIVACY.md), and
 * re-checks open requests for silence.
 */
export async function dailySweep(
  deps: Deps,
): Promise<{ deleted: number; cacheDeleted: number; scanned: number; flagged: number }> {
  const cutoff = new Date(Date.parse(deps.clock.now()) - RETENTION_DAYS * DAY_MS).toISOString();
  const deleted = await deps.findings.deleteOlderThan(cutoff);
  const cacheDeleted = await deps.cache.deleteOlderThan(cutoff);
  const keys = await deps.search.openRequests(DAILY_SCAN_LIMIT);
  let flagged = 0;
  for (const issueKey of keys) {
    try {
      const snapshot = await deps.requests.load(issueKey, 'app');
      if (snapshot && (await refreshSilent(snapshot, deps))) flagged += 1;
    } catch (error) {
      deps.log.warn('daily sweep skipped a request', { issueKey, error: errorName(error) });
    }
  }
  return { deleted, cacheDeleted, scanned: keys.length, flagged };
}
