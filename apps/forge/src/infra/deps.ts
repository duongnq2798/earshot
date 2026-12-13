import type { Deps } from '../ports';
import { ForgeDemo } from './demo';
import { ensureSchema, forgeSql } from './forge-sql';
import { forgeJiraAs } from './jira';
import {
  ForgePoster,
  ForgeProjects,
  ForgeProperty,
  ForgeRequests,
  ForgeSearch,
} from './jira-ports';
import { forgeKeyValue, KvsSettings } from './kvs';
import { ForgeLlm } from './llm';
import { consoleLog, ForgeQueue, ForgeRealtime } from './platform';
import { SqlCache, SqlFindingStore, SqlUsage } from './sql';

const llm = new ForgeLlm();

/** The production wiring: every port backed by its Forge service. */
export function forgeDeps(): Deps {
  const findings = new SqlFindingStore(forgeSql, ensureSchema);
  return {
    log: consoleLog,
    clock: { now: () => new Date().toISOString() },
    findings,
    cache: new SqlCache(forgeSql, ensureSchema),
    usage: new SqlUsage(forgeSql, ensureSchema),
    settings: new KvsSettings(forgeKeyValue),
    llm,
    queue: new ForgeQueue(),
    realtime: new ForgeRealtime(consoleLog),
    requests: new ForgeRequests(forgeJiraAs, findings),
    poster: new ForgePoster(forgeJiraAs),
    search: new ForgeSearch(forgeJiraAs),
    property: new ForgeProperty(forgeJiraAs, consoleLog),
    projects: new ForgeProjects(forgeJiraAs),
    demo: new ForgeDemo(forgeJiraAs),
  };
}
