import { type FindingRow, toProperty } from '../domain/finding';
import type { RulesOnlyWhy } from '../domain/settings';
import type { Deps } from '../ports';

/** Refreshes the indexed issue property and tells open panels which finding changed. */
export async function syncIssue(
  issueKey: string,
  issueId: string,
  changedId: string,
  deps: Deps,
): Promise<void> {
  await deps.property.set(issueKey, toProperty(await deps.findings.forIssue(issueKey)));
  await deps.realtime.publish({ issueId, findingId: changedId });
}

export async function saveAndSync(row: FindingRow, issueId: string, deps: Deps): Promise<void> {
  await deps.findings.save(row);
  await syncIssue(row.issueKey, issueId, row.id, deps);
}

/** Records why triage last ran on rules alone, for the admin Health tab. */
export async function noteRulesOnly(why: RulesOnlyWhy, deps: Deps): Promise<void> {
  await deps.settings.saveHealth({ lastRulesOnly: { why, at: deps.clock.now() } });
}
