# Earshot Plan 2: the Forge app

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Earshot Forge app on top of the Plan 1 engine: comment and issue triggers that find replies the customer never saw, a language model check for borderline notes, the issue panel (warning, Post as reply to customer, Not for the customer, Customer's view), the Customer blind spots queue page, the admin page (settings and Health), deployed to the development environment with masked live proof.

**Architecture:** `apps/forge` is split into four layers. `src/domain` maps Jira and JSM REST replies to engine types and defines the stored rows; `src/services` holds every decision and takes a `Deps` object of ports, so it is tested with in-memory fakes; `src/infra` implements the ports with Forge SQL, KVS, `@forge/api`, `@forge/llm`, `@forge/events` and `@forge/realtime`; `src/handlers` and `src/index.ts` are thin Forge entry points. The UI Kit front ends call resolvers that always answer `{ ok, data }` or `{ ok: false, error }`. Jira stays the source of truth: the panel re-reads the request and reconciles findings each time it opens.

**Tech Stack:** Node 24 (`nodejs24.x` runtime), TypeScript 7 (Bundler resolution, no `.js` suffixes in `apps/forge`), vitest 5, Biome 2.6, Forge CLI 15.1.0, `@forge/api` 8.5.0, `@forge/bridge` 7.3.0, `@forge/events` 3.0.10, `@forge/kvs` 2.1.2, `@forge/llm` 1.0.10, `@forge/react` 12.5.0, `@forge/realtime` 1.0.3, `@forge/resolver` 2.0.2, `@forge/sql` 4.0.10, React 18.3.1, zod 4, yaml 2.9.1.

**Spec:** `docs/superpowers/specs/2026-12-13-earshot-design.md` (with the day-one answers in `docs/superpowers/plans/2026-12-13-plan-1-evidence/s0-decisions.md`).

**Plans that follow:** Plan 3, the Rovo agent, actions and skill; Set up the demo and Remove demo data (admin buttons, simulated ages); `eval/dev2` and `eval/blind`; `JUDGES.md`; the production deploy. It is written after this plan lands, using this plan's evidence.

## Global Constraints

- Everything in Plan 1's Global Constraints still holds: English only (test note texts may be Spanish, German, French or Portuguese, never Vietnamese); never commit the builder's name, a site hostname, an account ID or an email address other than `@example.com` / `.example` ones; all live output goes through `scripts/mask.sh` (via `scripts/proof.sh` or `scripts/save-proof.sh`); no remote and no push; never type credentials; every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `apps/forge` uses `moduleResolution: "Bundler"` and imports without `.js` suffixes; `packages/engine` keeps NodeNext. The engine is consumed through its `dist` build, so run `npm run build` (which runs `tsc -b` first) after changing the engine and before `forge deploy`.
- Runs on Atlassian: the manifest declares no `permissions.external`, `remotes`, `endpoint`, `services`, web trigger or container. A manifest test enforces it.
- Scopes, exactly: `read:jira-work`, `write:jira-work`, `read:servicedesk-request`, `write:servicedesk-request`, `storage:app`. Install on Jira only.
- Background work (triggers, queue consumer, daily sweep) runs as the app. Everything a person opens runs as that person: the panel reads the request as the viewer, the reply is posted as the agent, the blind-spots list is filtered by what the viewer can see. A viewer who cannot see a request gets nothing from Earshot.
- Resolvers take the issue key from `context.extension.issue.key` and the project key from `context.extension.project.key`, never from the browser's payload.
- The reply goes through `POST /rest/servicedeskapi/request/{key}/comment` with `public: true`, as the agent. Earshot never edits or deletes an existing comment.
- Stored data: the evidence quote only (at most `EVIDENCE_MAX` = 240 characters), never the whole comment; findings older than 180 days are deleted daily. Realtime events carry an issue ID and a finding ID only. Logs carry error names and counts, never note text, names or email addresses.
- Language model: on by default, at most 200 calls a day by default, cap at most 5,000; the newest active Claude Haiku from `list()`; at the cap, off, on error or on an unusable reply, triage continues on rules alone and the Health tab says why.
- Forge SQL: append-only migrations, bound parameters only, ISO 8601 text times, the call table is `usage_day` (`usage` is a MySQL reserved word).
- Issue property `earshot` (indexed): `unseen` and `silentOutside` are the strings `"true"` / `"false"` (entity properties have no boolean type), `openFindings` is a number. JQL: `issue.property[earshot].unseen = "true"`.
- UI Kit with `render: native`; editable fields are uncontrolled (`useForm` `register`), because a controlled UI Kit field loses keystrokes through the bridge.
- Live checks run on the development environment of the development site only. Read the site from the main repository's `.claude/handoff/TAKEOVER.md`, export it as `SITE`, and never write it into a file. A production deploy needs the user's yes in chat.
- Forge CLI 15.1.0 needs Node 24.22 or newer; if `node --version` is older, put a newer Node first on `PATH` for Forge commands only.

## Review Focus

1. The same reply posted twice (a double click, two agents, a retried request) must create one public comment, and the second press must say the reply was already posted. Test in Task 7 (`does not post twice when the button is pressed again`).
2. A person who cannot see a request must get nothing from the panel, the preview, the reply button or the blind-spots page, whatever issue key the browser sends. Tests in Task 7 (`shows nothing to a person who cannot see the request`, `refuses a person who cannot see the request`, `lists only requests the calling user can see`) and Task 9 (`takes the request from the Forge context, never from the payload`).
3. A note made public, edited or deleted after its warning (with or without a trigger arriving) must lose its warning, and a dismissed note that did not change must stay dismissed. Tests in Task 5 (`clears the warning when the note is made public`, `clears the warning of a deleted note even when the event has no issue`, `does not reopen a dismissed note that did not change`) and Task 7 (`clears a warning whose note was made public while no trigger arrived`).
4. The language model switched off, at its daily cap, failing, or answering nonsense must leave triage working on rules alone, record why for the Health tab, call the model at most once per note text, and log no note text. Tests in Task 6.
5. Customer-facing status names that do not line up with the changelog (a renamed status, a missing history entry) must fall back to internal names instead of shifting every label. Test in Task 3 (`falls back to internal names when the two histories do not line up`).

## Decisions this plan makes

Each refines the spec where the platform or the day-one answers require it. The executor follows them as written.

1. **No `visible_event` table (spec §9.1).** The customer timeline is rebuilt from Jira each time the panel opens (spec §11: Jira is the source of truth). The one fact Jira does not keep, "this note was changed to public", is read from findings cleared with `made_public`.
2. **`finding` columns (spec §9.1)** add `project_key` (blind-spots queries), `clear_reason`, `resent_comment_id` and `updated_at`.
3. **The language model switch and daily cap are per install, not per project (spec §6.5, §9.2).** The cap protects one install's Forge LLM quota, so one number for the install is the honest control. Notification switches and N, M stay per project.
4. **Issue property flags are strings** (`"true"` / `"false"`), because `jira:entityProperty` indexes no boolean type.
5. **No display condition on the panel (spec §7.2, §11).** The manifest's `displayConditions` is untyped and unverified; on an issue that is not a service request the panel shows a short empty state instead.
6. **Edits (spec §7.2 "comment updated").** Forge has `avi:jira:deleted:comment` but no comment-updated event in the scope list; a note edited to public is caught when the panel opens (reconcile). Task 11 checks live whether editing fires `avi:jira:commented:issue`.
7. **The panel's catch-up scores missed notes on rules alone**, so opening panels never spends the language model cap; a missed borderline note waits for its trigger.
8. **Triggers load the request** (issue, changelog, comments, status history) instead of scoring from the event payload alone (s0 answer 2): scoring needs the reporter, participants and colleague names, and silent outside needs the history. Spike latency (about 1.5 s per trigger) leaves room under the 15-second goal.
9. **Blind-spots visibility uses a bulk issue fetch as the viewer** instead of a JQL search (spec §7.4): Jira returns only the issues the viewer may see, the same effect, in one call per 100 keys.
10. **No "Load more" on the timeline (spec §11).** The panel shows the latest 200 events and says how many older ones are hidden.
11. **No batch rescan consumer for blind spots (spec §7.2).** The daily sweep (200 open requests) and panel opens keep silent outside current.
12. **The Organizations changelog format is not verified yet.** `jsm-map.ts` reads organization IDs as digit runs and names split on ", "; Task 11 checks it live and fixes the mapping test-first if it differs.

## File map

| Path | Responsibility |
|---|---|
| `apps/forge/manifest.yml` | Modules, functions, scopes, resources |
| `apps/forge/src/keys.ts` | Names shared across the app: queue, Realtime channel, property key, KVS keys, retention |
| `apps/forge/src/domain/finding.ts` | `FindingRow`, constructors, status changes, issue property values |
| `apps/forge/src/domain/settings.ts` | Project and global settings, Health, lenient readers, zod schemas |
| `apps/forge/src/domain/hash.ts` | Content hash of a note under the current rules version |
| `apps/forge/src/domain/jsm-map.ts` | Jira and JSM REST replies to a `RequestSnapshot` of engine events |
| `apps/forge/src/ports.ts` | `Deps`: every outside dependency as an interface |
| `apps/forge/src/services/*.ts` | Triage (`notes`), language model (`confirm`), silent outside (`silent`), daily sweep (`daily`), panel, blind spots, admin, shared helpers |
| `apps/forge/src/infra/*.ts` | Forge implementations of the ports, and `deps.ts` wiring them |
| `apps/forge/src/handlers/*.ts`, `apps/forge/src/index.ts` | Event and resolver entry points |
| `apps/forge/src/frontend/*.tsx`, `view.ts` | UI Kit panel, queue page, admin page; tested pure helpers |
| `apps/forge/test/fixtures.ts`, `fakes.ts` | REST reply builders and in-memory fakes for every port |

---

### Task 1: Forge app scaffold and manifest

**Files:**
- Create: `apps/forge/package.json`, `apps/forge/tsconfig.json`, `apps/forge/manifest.yml`, `apps/forge/static/icons/ear.svg`, `apps/forge/src/keys.ts`
- Modify: `package.json` (root `build` script), `biome.json` (classic JSX runtime), `package-lock.json`
- Test: `apps/forge/test/manifest.test.ts`

**Interfaces:**
- Consumes: the Earshot app ID registered in Plan 1 (`spike/probe/manifest.yml`).
- Produces: `QUEUES.confirm = 'confirm-queue'`, `REALTIME_CHANNEL = 'earshot-findings'`, `PROPERTY_KEY = 'earshot'`, `KVS_KEYS.global | project(key) | health`, `DAY_MS`, `RETENTION_DAYS = 180`, `DAILY_SCAN_LIMIT = 200`, `RECONCILE_DAYS = 30`. Manifest handler names that Task 9 must export from `src/index.ts`: `onCommented`, `onCommentDeleted`, `onIssueUpdated`, `onLifecycle`, `confirmConsumer`, `dailySweep`, `panelResolver`, `queueResolver`, `adminResolver`. Resolver resources that Task 10 creates: `src/frontend/panel.tsx`, `queue.tsx`, `admin.tsx`.

- [ ] **Step 1: Create the workspace package**

`apps/forge/package.json`:
```json
{
  "name": "@earshot/forge",
  "version": "0.1.0",
  "private": true,
  "description": "Earshot, the Forge app for Jira Service Management.",
  "license": "MIT",
  "scripts": {
    "build": "tsc -p tsconfig.json"
  },
  "dependencies": {
    "@earshot/engine": "*",
    "@forge/api": "8.5.0",
    "@forge/bridge": "7.3.0",
    "@forge/events": "3.0.10",
    "@forge/kvs": "2.1.2",
    "@forge/llm": "1.0.10",
    "@forge/react": "12.5.0",
    "@forge/realtime": "1.0.3",
    "@forge/resolver": "2.0.2",
    "@forge/sql": "4.0.10",
    "react": "18.3.1",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@types/react": "18.3.32",
    "yaml": "2.9.1"
  }
}
```

`apps/forge/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["src", "test"]
}
```

In the root `package.json`, change the `build` script to:
```json
"build": "tsc -b && npm run build -w @earshot/forge",
```
In `biome.json`, replace the `javascript` entry with:
```json
"javascript": {
  "jsxRuntime": "reactClassic",
  "formatter": { "quoteStyle": "single", "semicolons": "always" }
},
```
(The UI Kit files import React explicitly; without this Biome reports the React import as unused.)

Run: `npm install`
Expected: installs the `@forge/*` packages, React and zod; `package-lock.json` changes.

- [ ] **Step 2: Write the failing manifest test**

`apps/forge/test/manifest.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { QUEUES } from '../src/keys';

interface Manifest {
  app: { id: string; runtime: { name: string } };
  permissions: { scopes: string[]; external?: unknown };
  modules: Record<string, { key: string; function?: string; handler?: string; queue?: string }[]>;
  resources: { key: string; path: string }[];
  remotes?: unknown;
  endpoint?: unknown;
  services?: unknown;
}

const manifest = parse(
  readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n'),
) as Manifest;

describe('manifest', () => {
  it('keeps Runs on Atlassian: no egress, no remote, no web trigger, no container', () => {
    expect(manifest.permissions.external).toBeUndefined();
    expect(manifest.remotes).toBeUndefined();
    expect(manifest.endpoint).toBeUndefined();
    expect(manifest.services).toBeUndefined();
    expect(Object.keys(manifest.modules).filter((k) => k.startsWith('webtrigger'))).toEqual([]);
    expect(Object.keys(manifest.modules)).not.toContain('containers');
  });

  it('asks for the minimum scopes', () => {
    expect(manifest.permissions.scopes).toEqual([
      'read:jira-work',
      'write:jira-work',
      'read:servicedesk-request',
      'write:servicedesk-request',
      'storage:app',
    ]);
  });

  it('points every module function at a declared function and the queue at QUEUES', () => {
    const functions = new Set((manifest.modules.function ?? []).map((f) => f.key));
    const used = Object.entries(manifest.modules)
      .filter(([name]) => name !== 'function')
      .flatMap(([, list]) =>
        list.flatMap((m) => {
          const resolver = (m as { resolver?: { function: string } }).resolver?.function;
          return [m.function, resolver].filter((f): f is string => typeof f === 'string');
        }),
      );
    expect(used.filter((f) => !functions.has(f))).toEqual([]);
    expect(manifest.modules.consumer?.[0]?.queue).toBe(QUEUES.confirm);
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run apps/forge/test/manifest.test.ts`
Expected: FAIL, `Cannot find module '../src/keys'`.

- [ ] **Step 4: Write the keys, the icon and the manifest**

`apps/forge/src/keys.ts`:
```ts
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
} as const;

export const DAY_MS = 86_400_000;
/** Findings older than this are deleted by the daily sweep (spec §7.4). */
export const RETENTION_DAYS = 180;
/** Open requests the daily sweep re-checks for silent outside. */
export const DAILY_SCAN_LIMIT = 200;
/** Internal notes this recent are re-scored when the panel opens, in case a trigger was missed. */
export const RECONCILE_DAYS = 30;
```

`apps/forge/static/icons/ear.svg`:
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0C66E4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><title>Earshot</title><path d="M6 9a6 6 0 1 1 12 0c0 3-2 4-3 5.5S14 18 12 19.5 8.5 21 7.5 19.5"/><path d="M9.5 9a2.5 2.5 0 1 1 5 0c0 1.5-1.5 2-1.5 3.5"/></svg>
```

The app ID is the one Plan 1 registered (copy it from `spike/probe/manifest.yml`; it is the same value as below).

`apps/forge/manifest.yml`:
```yaml
app:
  id: ari:cloud:ecosystem::app/9804114d-8fbf-46cc-af17-ecea59f58b28
  runtime:
    name: nodejs24.x
permissions:
  scopes:
    - read:jira-work
    - write:jira-work
    - read:servicedesk-request
    - write:servicedesk-request
    - storage:app
modules:
  trigger:
    - key: on-commented
      function: on-commented-fn
      events:
        - avi:jira:commented:issue
      filter:
        ignoreSelf: true
    - key: on-comment-deleted
      function: on-comment-deleted-fn
      events:
        - avi:jira:deleted:comment
    - key: on-issue-updated
      function: on-issue-updated-fn
      events:
        - avi:jira:updated:issue
      filter:
        ignoreSelf: true
    - key: on-app-lifecycle
      function: on-lifecycle-fn
      events:
        - avi:forge:installed:app
        - avi:forge:upgraded:app
  consumer:
    - key: confirm-consumer
      queue: confirm-queue
      function: confirm-consumer-fn
  scheduledTrigger:
    - key: daily-sweep
      function: daily-fn
      interval: day
  jira:issuePanel:
    - key: earshot-panel
      resource: panel
      render: native
      resolver:
        function: panel-resolver-fn
      title: Earshot
      icon: resource:icons;ear.svg
  jiraServiceManagement:queuePage:
    - key: earshot-blind-spots
      resource: queue
      render: native
      resolver:
        function: queue-resolver-fn
      title: Customer blind spots
      icon: resource:icons;ear.svg
  jira:adminPage:
    - key: earshot-admin
      resource: admin
      render: native
      resolver:
        function: admin-resolver-fn
      title: Earshot
  jira:entityProperty:
    - key: earshot-index
      entityType: issue
      propertyKey: earshot
      values:
        - path: unseen
          type: string
          searchAlias: earshotUnseen
        - path: silentOutside
          type: string
          searchAlias: earshotSilentOutside
        - path: openFindings
          type: number
          searchAlias: earshotOpenFindings
  llm:
    - key: earshot-llm
      model:
        - claude
  sql:
    - key: main
      engine: mysql
  function:
    - key: on-commented-fn
      handler: index.onCommented
    - key: on-comment-deleted-fn
      handler: index.onCommentDeleted
    - key: on-issue-updated-fn
      handler: index.onIssueUpdated
    - key: on-lifecycle-fn
      handler: index.onLifecycle
    - key: confirm-consumer-fn
      handler: index.confirmConsumer
      timeoutSeconds: 120
    - key: daily-fn
      handler: index.dailySweep
      timeoutSeconds: 900
    - key: panel-resolver-fn
      handler: index.panelResolver
    - key: queue-resolver-fn
      handler: index.queueResolver
    - key: admin-resolver-fn
      handler: index.adminResolver
resources:
  - key: panel
    path: src/frontend/panel.tsx
  - key: queue
    path: src/frontend/queue.tsx
  - key: admin
    path: src/frontend/admin.tsx
  - key: icons
    path: static/icons
```

- [ ] **Step 5: Run the tests and the whole check**

Run: `npx vitest run apps/forge/test/manifest.test.ts`
Expected: PASS (3 tests).

Run: `npm run check`
Expected: lint clean, build clean, 71 tests pass (68 engine, 3 app).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json biome.json apps/forge
git commit -m "chore(forge): Forge app scaffold and manifest

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Finding rows, settings and the content hash

**Files:**
- Create: `apps/forge/src/domain/finding.ts`, `apps/forge/src/domain/settings.ts`, `apps/forge/src/domain/hash.ts`
- Test: `apps/forge/test/domain/finding.test.ts`, `apps/forge/test/domain/settings.test.ts`

**Interfaces:**
- Consumes: from `@earshot/engine`: `Decision`, `SilentResult`, `AuthorKind`, `Reason`, `JSM_DEFAULT_SETTINGS`, `NotificationSettings`, `SILENT_DEFAULTS`, `SilentSettings`, `RULES_VERSION`.
- Produces:
  - `FindingRow` (fields: `id, issueKey, projectKey, kind, commentId, score, verdict, mode, reasons, evidence, authorKind, status, dismissReason, clearReason, actedBy, actedAt, resentCommentId, contentHash, createdAt, updatedAt`), `FindingKind = 'unseen_reply' | 'silent_outside'`, `FindingStatus = 'open' | 'resent' | 'dismissed' | 'cleared'`, `DISMISS_REASONS = ['to_colleague', 'quotes_customer', 'other']`, `DismissReason`, `ClearReason = 'made_public' | 'deleted' | 'rescored' | 'not_silent'`.
  - `unseenId(commentId) → 'u:<id>'`, `silentId(issueKey) → 's:<key>'`, `projectOf(issueKey)`.
  - `unseenFinding({issueKey, commentId, decision, authorKind, contentHash, now, previous}) → FindingRow`, `silentFinding({issueKey, result, now, previous}) → FindingRow`, `withStatus(row, {status, dismissReason?, clearReason?, actedBy?, resentCommentId?}, now) → FindingRow`.
  - `EarshotProperty {unseen: 'true'|'false', silentOutside: 'true'|'false', openFindings: number}`, `toProperty(rows) → EarshotProperty`.
  - `ProjectSettings {notifications, silent}`, `GlobalSettings {llmEnabled, dailyCap}`, `RulesOnlyWhy = 'off'|'cap'|'error'|'invalid'`, `Health {lastRulesOnly: {why, at} | null}`, `DEFAULT_PROJECT_SETTINGS`, `DEFAULT_GLOBAL_SETTINGS = {llmEnabled: true, dailyCap: 200}`, `DEFAULT_HEALTH`, `CAP_MAX = 5000`, `PROJECT_KEY_RE`, `ProjectSettingsSchema`, `GlobalSettingsSchema`, `readProjectSettings`, `readGlobalSettings`, `readHealth`.
  - `contentHash(text) → 64-hex sha256 of RULES_VERSION + "\n" + text`.

- [ ] **Step 1: Write the failing tests**

`apps/forge/test/domain/finding.test.ts`:
```ts
import { decide, type SilentResult, scoreNote } from '@earshot/engine';
import { describe, expect, it } from 'vitest';
import {
  projectOf,
  silentFinding,
  toProperty,
  unseenFinding,
  withStatus,
} from '../../src/domain/finding';

const decision = decide(
  scoreNote({
    text: 'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.',
    authorKind: 'human',
    reporter: { accountId: 'acc-cust', displayName: 'Maria Lopez' },
    participants: [],
    colleagues: [],
    projectKey: 'HR',
    resolvedAfterMinutes: null,
  }),
  { status: 'not-needed' },
);

const unseen = (now: string) =>
  unseenFinding({
    issueKey: 'HR-12',
    commentId: '501',
    decision,
    authorKind: 'human',
    contentHash: 'h1',
    now,
    previous: null,
  });

const silent = (since: string): SilentResult => ({
  flagged: true,
  waiting: true,
  workingDays: 4,
  internalNotes: 3,
  internalStatusChanges: 0,
  since,
  text: 'The customer has heard nothing for 4 working days.',
});

describe('findings', () => {
  it('keys unseen findings by comment and silent findings by request', () => {
    expect(unseen('2026-12-10T00:00:00.000Z')).toMatchObject({
      id: 'u:501',
      projectKey: 'HR',
      kind: 'unseen_reply',
      status: 'open',
      verdict: 'likely',
    });
    const row = silentFinding({
      issueKey: 'HR-12',
      result: silent('2026-12-01T00:00:00.000Z'),
      now: '2026-12-10T00:00:00.000Z',
      previous: null,
    });
    expect(row).toMatchObject({
      id: 's:HR-12',
      kind: 'silent_outside',
      contentHash: '2026-12-01T00:00:00.000Z',
    });
  });

  it('reads the project key from issue keys with underscores and digits', () => {
    expect(projectOf('IT_OPS2-7')).toBe('IT_OPS2');
  });

  it('keeps the first creation time when a finding is re-scored', () => {
    const first = unseen('2026-12-01T00:00:00.000Z');
    const again = unseenFinding({
      issueKey: 'HR-12',
      commentId: '501',
      decision,
      authorKind: 'human',
      contentHash: 'h2',
      now: '2026-12-05T00:00:00.000Z',
      previous: first,
    });
    expect(again.createdAt).toBe('2026-12-01T00:00:00.000Z');
    expect(again.updatedAt).toBe('2026-12-05T00:00:00.000Z');
  });

  it('starts a new silent span when the waiting-since time moves', () => {
    const first = silentFinding({
      issueKey: 'HR-12',
      result: silent('2026-12-01T00:00:00.000Z'),
      now: '2026-12-04T00:00:00.000Z',
      previous: null,
    });
    const later = silentFinding({
      issueKey: 'HR-12',
      result: silent('2026-12-08T00:00:00.000Z'),
      now: '2026-12-10T00:00:00.000Z',
      previous: first,
    });
    expect(later.createdAt).toBe('2026-12-10T00:00:00.000Z');
  });

  it('records who acted and when only for a person', () => {
    const row = unseen('2026-12-01T00:00:00.000Z');
    const resent = withStatus(
      row,
      { status: 'resent', actedBy: 'acc-agent', resentCommentId: '777' },
      '2026-12-02T00:00:00.000Z',
    );
    expect(resent).toMatchObject({
      actedBy: 'acc-agent',
      actedAt: '2026-12-02T00:00:00.000Z',
      resentCommentId: '777',
    });
    const cleared = withStatus(
      row,
      { status: 'cleared', clearReason: 'deleted' },
      '2026-12-03T00:00:00.000Z',
    );
    expect(cleared).toMatchObject({ actedBy: null, actedAt: null, clearReason: 'deleted' });
  });

  it('indexes open findings only, as strings and a count', () => {
    const open = unseen('2026-12-01T00:00:00.000Z');
    const done = withStatus(
      open,
      { status: 'dismissed', dismissReason: 'other' },
      '2026-12-02T00:00:00.000Z',
    );
    expect(toProperty([open])).toEqual({ unseen: 'true', silentOutside: 'false', openFindings: 1 });
    expect(toProperty([done])).toEqual({
      unseen: 'false',
      silentOutside: 'false',
      openFindings: 0,
    });
  });
});
```

`apps/forge/test/domain/settings.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { contentHash } from '../../src/domain/hash';
import {
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_PROJECT_SETTINGS,
  readGlobalSettings,
  readHealth,
  readProjectSettings,
} from '../../src/domain/settings';

describe('settings', () => {
  it('falls back to the defaults for missing or broken stored values', () => {
    expect(readProjectSettings(undefined)).toEqual(DEFAULT_PROJECT_SETTINGS);
    expect(readProjectSettings({ notifications: 'yes' })).toEqual(DEFAULT_PROJECT_SETTINGS);
    expect(readGlobalSettings({ llmEnabled: true, dailyCap: -1 })).toEqual(DEFAULT_GLOBAL_SETTINGS);
    expect(readHealth(42)).toEqual({ lastRulesOnly: null });
  });

  it('keeps valid stored values', () => {
    expect(readGlobalSettings({ llmEnabled: false, dailyCap: 50 })).toEqual({
      llmEnabled: false,
      dailyCap: 50,
    });
    const custom = {
      ...DEFAULT_PROJECT_SETTINGS,
      silent: { minWorkingDays: 5, minInternalEvents: 1 },
    };
    expect(readProjectSettings(custom)).toEqual(custom);
  });

  it('hashes the same note the same way and a changed note differently', () => {
    expect(contentHash('Hi Maria')).toBe(contentHash('Hi Maria'));
    expect(contentHash('Hi Maria')).not.toBe(contentHash('Hi Maria.'));
    expect(contentHash('x')).toMatch(/^[0-9a-f]{64}$/);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/domain`
Expected: FAIL, `Cannot find module '../../src/domain/finding'` and `Cannot find module '../../src/domain/hash'`.

- [ ] **Step 3: Write the domain modules**

`apps/forge/src/domain/finding.ts`:
```ts
import type { AuthorKind, Decision, Reason, SilentResult } from '@earshot/engine';

export type FindingKind = 'unseen_reply' | 'silent_outside';
export type FindingStatus = 'open' | 'resent' | 'dismissed' | 'cleared';
export const DISMISS_REASONS = ['to_colleague', 'quotes_customer', 'other'] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];
export type ClearReason = 'made_public' | 'deleted' | 'rescored' | 'not_silent';

/** One row of the `finding` table (spec §9.1, plus project_key, clear_reason, resent_comment_id). */
export interface FindingRow {
  id: string;
  issueKey: string;
  projectKey: string;
  kind: FindingKind;
  commentId: string | null;
  score: number;
  verdict: 'likely' | 'possible' | null;
  mode: 'hybrid' | 'rules-only';
  reasons: Reason[];
  /** The evidence quote only, never the whole comment (spec §7.4). */
  evidence: string;
  authorKind: AuthorKind | null;
  status: FindingStatus;
  dismissReason: DismissReason | null;
  clearReason: ClearReason | null;
  actedBy: string | null;
  actedAt: string | null;
  resentCommentId: string | null;
  /** unseen_reply: sha256 of the rules version and the note; silent_outside: the waiting-since time. */
  contentHash: string | null;
  createdAt: string;
  updatedAt: string;
}

export const unseenId = (commentId: string) => `u:${commentId}`;
export const silentId = (issueKey: string) => `s:${issueKey}`;
export const projectOf = (issueKey: string) => issueKey.slice(0, issueKey.lastIndexOf('-'));

export function unseenFinding(input: {
  issueKey: string;
  commentId: string;
  decision: Decision;
  authorKind: AuthorKind;
  contentHash: string;
  now: string;
  previous: FindingRow | null;
}): FindingRow {
  const { decision, previous } = input;
  return {
    id: unseenId(input.commentId),
    issueKey: input.issueKey,
    projectKey: projectOf(input.issueKey),
    kind: 'unseen_reply',
    commentId: input.commentId,
    score: decision.score,
    verdict: decision.verdict,
    mode: decision.mode,
    reasons: decision.reasons,
    evidence: decision.evidence,
    authorKind: input.authorKind,
    status: 'open',
    dismissReason: null,
    clearReason: null,
    actedBy: null,
    actedAt: null,
    resentCommentId: null,
    contentHash: input.contentHash,
    createdAt: previous?.createdAt ?? input.now,
    updatedAt: input.now,
  };
}

export function silentFinding(input: {
  issueKey: string;
  result: SilentResult;
  now: string;
  previous: FindingRow | null;
}): FindingRow {
  const { result, previous } = input;
  const same = previous?.status === 'open' && previous.contentHash === result.since;
  return {
    id: silentId(input.issueKey),
    issueKey: input.issueKey,
    projectKey: projectOf(input.issueKey),
    kind: 'silent_outside',
    commentId: null,
    score: 0,
    verdict: null,
    mode: 'hybrid',
    reasons: [{ code: 'silent-outside', points: 0, text: result.text }],
    evidence: result.text,
    authorKind: null,
    status: 'open',
    dismissReason: null,
    clearReason: null,
    actedBy: null,
    actedAt: null,
    resentCommentId: null,
    contentHash: result.since,
    createdAt: same && previous ? previous.createdAt : input.now,
    updatedAt: input.now,
  };
}

export function withStatus(
  row: FindingRow,
  change: {
    status: FindingStatus;
    dismissReason?: DismissReason;
    clearReason?: ClearReason;
    actedBy?: string;
    resentCommentId?: string;
  },
  now: string,
): FindingRow {
  return {
    ...row,
    status: change.status,
    dismissReason: change.dismissReason ?? row.dismissReason,
    clearReason: change.clearReason ?? row.clearReason,
    actedBy: change.actedBy ?? row.actedBy,
    actedAt: change.actedBy ? now : row.actedAt,
    resentCommentId: change.resentCommentId ?? row.resentCommentId,
    updatedAt: now,
  };
}

/** Indexed issue property. Entity properties index strings and numbers, not booleans. */
export interface EarshotProperty {
  unseen: 'true' | 'false';
  silentOutside: 'true' | 'false';
  openFindings: number;
}

export function toProperty(rows: FindingRow[]): EarshotProperty {
  const open = rows.filter((r) => r.status === 'open');
  const flag = (kind: FindingKind) => (open.some((r) => r.kind === kind) ? 'true' : 'false');
  return {
    unseen: flag('unseen_reply'),
    silentOutside: flag('silent_outside'),
    openFindings: open.length,
  };
}
```

`apps/forge/src/domain/settings.ts`:
```ts
import {
  JSM_DEFAULT_SETTINGS,
  type NotificationSettings,
  SILENT_DEFAULTS,
  type SilentSettings,
} from '@earshot/engine';
import { z } from 'zod';

/** Per project: mirrors Project settings > Customer notifications, plus silent-outside N and M. */
export interface ProjectSettings {
  notifications: NotificationSettings;
  silent: SilentSettings;
}

/** Per install: the language model switch and its daily call cap (spec §4.5). */
export interface GlobalSettings {
  llmEnabled: boolean;
  dailyCap: number;
}

export type RulesOnlyWhy = 'off' | 'cap' | 'error' | 'invalid';

export interface Health {
  lastRulesOnly: { why: RulesOnlyWhy; at: string } | null;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  notifications: JSM_DEFAULT_SETTINGS,
  silent: SILENT_DEFAULTS,
};
export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = { llmEnabled: true, dailyCap: 200 };
export const DEFAULT_HEALTH: Health = { lastRulesOnly: null };
export const CAP_MAX = 5000;
export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;

export const ProjectSettingsSchema = z.object({
  notifications: z.object({
    requestCreated: z.boolean(),
    publicCommentAdded: z.boolean(),
    publicCommentEdited: z.boolean().nullable(),
    customerVisibleStatusChanged: z.boolean(),
    requestResolved: z.boolean(),
    requestReopened: z.boolean(),
    participantAdded: z.boolean(),
    organizationAdded: z.boolean(),
  }),
  silent: z.object({
    minWorkingDays: z.number().int().min(1).max(30),
    minInternalEvents: z.number().int().min(1).max(50),
  }),
});

export const GlobalSettingsSchema = z.object({
  llmEnabled: z.boolean(),
  dailyCap: z.number().int().min(0).max(CAP_MAX),
});

const HealthSchema = z.object({
  lastRulesOnly: z
    .object({ why: z.enum(['off', 'cap', 'error', 'invalid']), at: z.string() })
    .nullable(),
});

/** Stored values are read leniently: anything that does not parse falls back to the defaults. */
export function readProjectSettings(value: unknown): ProjectSettings {
  const parsed = ProjectSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_PROJECT_SETTINGS;
}

export function readGlobalSettings(value: unknown): GlobalSettings {
  const parsed = GlobalSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_GLOBAL_SETTINGS;
}

export function readHealth(value: unknown): Health {
  const parsed = HealthSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_HEALTH;
}
```

`apps/forge/src/domain/hash.ts`:
```ts
import { createHash } from 'node:crypto';
import { RULES_VERSION } from '@earshot/engine';

/** Cache and change key for a note: the same text under the same rules gives the same hash. */
export function contentHash(text: string): string {
  return createHash('sha256').update(`${RULES_VERSION}\n${text}`).digest('hex');
}
```

- [ ] **Step 4: Run the tests and the whole check**

Run: `npx vitest run apps/forge/test/domain`
Expected: PASS (9 tests).

Run: `npm run check`
Expected: lint and build clean, 80 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/forge/src/domain apps/forge/test/domain
git commit -m "feat(forge): finding rows, settings and content hash

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Jira and JSM replies to engine events

**Files:**
- Create: `apps/forge/src/domain/jsm-map.ts`
- Modify: `packages/engine/src/timeline.ts` (one title), `packages/engine/test/timeline.test.ts` (its expectation)
- Test: `apps/forge/test/fixtures.ts`, `apps/forge/test/domain/jsm-map.test.ts`

**Interfaces:**
- Consumes: from `@earshot/engine`: `adfToText`, `Actor`, `NoteInput`, `Organization`, `Person`, `RawEvent`, `RequestPeople`.
- Produces:
  - REST shapes `RawUser`, `RawIssue {id, key, fields, names}`, `RawHistoryItem`, `RawHistory`, `RawComment`, `RawStatus`, `RawRequest {issue, histories (oldest first), comments (oldest first), statuses (newest first), madePublic: Set<string>}`.
  - `NoteRecord {id, actor, isPublic, text, created, updated}`; `RequestSnapshot {issueId, issueKey, projectKey, summary, done, resolvedAt, people, events, comments, supportNames}`.
  - `ISSUE_KEY_RE`, `actorOf(user, customers) → Actor`, `mapSnapshot(raw) → RequestSnapshot`, `resolvedAfter(snapshot, note) → number | null`, `noteInputFor(snapshot, note) → NoteInput`.
  - Test fixtures (`test/fixtures.ts`): `NOW = '2026-12-10T12:00:00.000Z'`, users `AGENT`, `COLLEAGUE`, `CUSTOMER` (the reporter, Maria Lopez), `AUTOMATION`; `comment(id, text, {author?, isPublic?, created?, updated?})`, `issue(key?, fields?)`, `RequestFixture`, `fixture(overrides?)`.

Facts this mapping relies on, all checked read-only on the development site: Jira's `/issue/{key}/changelog` pages oldest first; `servicedeskapi/request/{key}/status` is newest first, has one entry per transition (no entry for the initial status) and applies today's customer-facing names to old entries; participant changes carry comma-and-space separated account IDs in `from`/`to` and names in `fromString`/`toString`; the resolution item comes with the same timestamp as the done transition and is cleared on reopen; comments carry `jsdPublic`; app authors have `accountType: "app"`, customers `accountType: "customer"`.

- [ ] **Step 1: Write the fixtures and the failing tests**

`apps/forge/test/fixtures.ts`:
```ts
import type { RawComment, RawHistory, RawIssue, RawStatus, RawUser } from '../src/domain/jsm-map';

/** Jira and JSM REST replies as the development site returns them, trimmed to what Earshot reads. */
export const NOW = '2026-12-10T12:00:00.000Z';

export const AGENT: RawUser = {
  accountId: 'acc-agent',
  displayName: 'Sam Agent',
  accountType: 'atlassian',
};
export const COLLEAGUE: RawUser = {
  accountId: 'acc-col',
  displayName: 'Priya Shah',
  accountType: 'atlassian',
};
export const CUSTOMER: RawUser = {
  accountId: 'acc-cust',
  displayName: 'Maria Lopez',
  accountType: 'customer',
};
export const AUTOMATION: RawUser = {
  accountId: 'acc-auto',
  displayName: 'Automation for Jira',
  accountType: 'app',
};

const doc = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

export function comment(
  id: string,
  text: string,
  options: { author?: RawUser; isPublic?: boolean; created?: string; updated?: string } = {},
): RawComment {
  const created = options.created ?? '2026-12-09T09:00:00.000+0000';
  return {
    id,
    author: options.author ?? AGENT,
    body: doc(text),
    created,
    updated: options.updated ?? created,
    jsdPublic: options.isPublic ?? false,
  };
}

export function issue(key = 'HR-1', fields: Record<string, unknown> = {}): RawIssue {
  return {
    id: '10001',
    key,
    names: {
      customfield_10027: 'Request participants',
      customfield_10002: 'Organizations',
      customfield_10010: 'Request Type',
    },
    fields: {
      summary: 'Laptop will not start',
      project: { key: key.slice(0, key.lastIndexOf('-')) },
      reporter: CUSTOMER,
      creator: CUSTOMER,
      assignee: AGENT,
      created: '2026-11-30T09:00:00.000+0000',
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      resolutiondate: null,
      customfield_10027: [],
      customfield_10002: [],
      ...fields,
    },
  };
}

export interface RequestFixture {
  issue: RawIssue;
  histories: RawHistory[];
  comments: RawComment[];
  statuses: RawStatus[];
}

export const fixture = (overrides: Partial<RequestFixture> = {}): RequestFixture => ({
  issue: issue(),
  histories: [],
  comments: [],
  statuses: [],
  ...overrides,
});
```

`apps/forge/test/domain/jsm-map.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import {
  actorOf,
  mapSnapshot,
  noteInputFor,
  type RawHistory,
  resolvedAfter,
} from '../../src/domain/jsm-map';
import { AGENT, AUTOMATION, COLLEAGUE, CUSTOMER, comment, fixture, issue } from '../fixtures';

const status = (id: string, created: string, from: string, to: string): RawHistory => ({
  id,
  created,
  author: AGENT,
  items: [{ field: 'status', from: '1', to: '2', fromString: from, toString: to }],
});

const map = (overrides: Parameters<typeof fixture>[0]) =>
  mapSnapshot({ ...fixture(overrides), madePublic: new Set() });

describe('actorOf', () => {
  const customers = new Set(['acc-part']);
  it('tells automation, agents and other apps apart', () => {
    expect(actorOf(AUTOMATION, customers)).toMatchObject({ kind: 'automation', side: 'support' });
    expect(
      actorOf({ accountId: 'a', displayName: 'Rovo Service Agent', accountType: 'app' }, customers)
        .kind,
    ).toBe('agent');
    expect(
      actorOf({ accountId: 'a', displayName: 'Slack', accountType: 'app' }, customers).kind,
    ).toBe('app');
  });

  it('puts customers and request participants on the customer side', () => {
    expect(actorOf(CUSTOMER, customers).side).toBe('customer');
    expect(
      actorOf({ accountId: 'acc-part', displayName: 'Colleague of Maria' }, customers).side,
    ).toBe('customer');
    expect(actorOf(COLLEAGUE, customers)).toMatchObject({ kind: 'human', side: 'support' });
    expect(actorOf(undefined, customers)).toMatchObject({ accountId: 'unknown', side: 'support' });
  });
});

describe('mapSnapshot', () => {
  it('reads people from field names, not fixed field IDs', () => {
    const raw = issue('HR-3', {
      customfield_10027: [
        { accountId: 'acc-p', displayName: 'Ana Silva', accountType: 'customer' },
      ],
      customfield_10002: [{ id: 7, name: 'Acme Ltd' }],
    });
    const snapshot = map({ issue: raw });
    expect(snapshot.people).toEqual({
      reporter: { accountId: 'acc-cust', displayName: 'Maria Lopez' },
      participants: [{ accountId: 'acc-p', displayName: 'Ana Silva' }],
      organizations: [{ id: '7', name: 'Acme Ltd' }],
    });
    expect(snapshot.projectKey).toBe('HR');
  });

  it('pairs each transition with the customer-facing name by order (history is newest first)', () => {
    const snapshot = map({
      histories: [
        status('1', '2026-12-08T10:00:00.000+0000', 'Open', 'In Progress'),
        status('2', '2026-12-09T10:00:00.000+0000', 'In Progress', 'Waiting for support'),
      ],
      statuses: [
        { status: 'Being worked on', statusDate: { iso8601: '2026-12-09T10:00:00+0000' } },
        { status: 'Being worked on', statusDate: { iso8601: '2026-12-08T10:00:00+0000' } },
      ],
    });
    const changes = snapshot.events.filter((e) => e.type === 'status');
    expect(changes).toMatchObject([
      { to: 'In Progress', customerFrom: null, customerTo: 'Being worked on' },
      { to: 'Waiting for support', customerFrom: 'Being worked on', customerTo: 'Being worked on' },
    ]);
  });

  it('falls back to internal names when the two histories do not line up', () => {
    const snapshot = map({
      histories: [status('1', '2026-12-08T10:00:00.000+0000', 'Open', 'In Progress')],
      statuses: [],
    });
    expect(snapshot.events.find((e) => e.type === 'status')).toMatchObject({
      customerFrom: 'Open',
      customerTo: 'In Progress',
    });
  });

  it('follows the resolution field for done and was-done', () => {
    const resolved: RawHistory = {
      id: '3',
      created: '2026-12-09T10:00:00.000+0000',
      author: AGENT,
      items: [
        { field: 'resolution', from: null, to: '10000', fromString: null, toString: 'Done' },
        { field: 'status', from: '2', to: '3', fromString: 'In Progress', toString: 'Resolved' },
      ],
    };
    const reopened: RawHistory = {
      id: '4',
      created: '2026-12-10T10:00:00.000+0000',
      author: CUSTOMER,
      items: [
        { field: 'resolution', from: '10000', to: null, fromString: 'Done', toString: null },
        { field: 'status', from: '3', to: '2', fromString: 'Resolved', toString: 'In Progress' },
      ],
    };
    const changes = map({ histories: [resolved, reopened] }).events.filter(
      (e) => e.type === 'status',
    );
    expect(changes).toMatchObject([
      { done: true, wasDone: false },
      { done: false, wasDone: true },
    ]);
  });

  it('lists only newly added participants, named from the change', () => {
    const snapshot = map({
      histories: [
        {
          id: '5',
          created: '2026-12-09T10:00:00.000+0000',
          author: AGENT,
          items: [
            {
              field: 'Request participants',
              from: 'acc-a',
              to: 'acc-a, acc-b',
              fromString: 'Ana Silva',
              toString: 'Ana Silva, Ben Okafor',
            },
          ],
        },
      ],
    });
    expect(snapshot.events.find((e) => e.type === 'participant_added')).toMatchObject({
      added: [{ accountId: 'acc-b', displayName: 'Ben Okafor' }],
    });
  });

  it('turns comments into events with public flags and plain text', () => {
    const snapshot = map({
      comments: [
        comment('11', 'Internal: checking', { author: COLLEAGUE }),
        comment('12', 'Thanks!', { author: CUSTOMER, isPublic: true }),
      ],
    });
    expect(snapshot.comments.map((c) => [c.id, c.isPublic, c.actor.side, c.text])).toEqual([
      ['11', false, 'support', 'Internal: checking'],
      ['12', true, 'customer', 'Thanks!'],
    ]);
    expect(snapshot.events[0]).toMatchObject({ type: 'created', channel: 'portal' });
    expect(snapshot.supportNames).toEqual(['Priya Shah', 'Sam Agent']);
  });

  it('dates a note that was made public by its last update', () => {
    const snapshot = mapSnapshot({
      ...fixture({
        comments: [
          comment('13', 'Hi Maria', {
            isPublic: true,
            created: '2026-12-09T09:00:00.000+0000',
            updated: '2026-12-09T11:30:00.000+0000',
          }),
        ],
      }),
      madePublic: new Set(['13']),
    });
    expect(snapshot.events.find((e) => e.type === 'comment')).toMatchObject({
      madePublic: true,
      at: '2026-12-09T11:30:00.000Z',
    });
  });

  it('marks a request raised by an agent as created through another channel', () => {
    const snapshot = map({ issue: issue('HR-4', { creator: AGENT }) });
    expect(snapshot.events[0]).toMatchObject({ type: 'created', channel: 'other' });
  });
});

describe('resolvedAfter', () => {
  const done = (comments: ReturnType<typeof comment>[]) =>
    map({
      issue: issue('HR-5', {
        status: { name: 'Resolved', statusCategory: { key: 'done' } },
        resolutiondate: '2026-12-09T09:05:00.000+0000',
      }),
      comments,
    });

  it('counts minutes from the note to the resolution', () => {
    const snapshot = done([comment('21', 'Hi Maria, fixed.')]);
    const note = snapshot.comments[0];
    expect(note && resolvedAfter(snapshot, note)).toBe(5);
    expect(note && noteInputFor(snapshot, note).resolvedAfterMinutes).toBe(5);
  });

  it('gives nothing when a public reply came in between', () => {
    const snapshot = done([
      comment('21', 'Hi Maria, fixed.'),
      comment('22', 'Done, Maria!', { isPublic: true, created: '2026-12-09T09:02:00.000+0000' }),
    ]);
    const note = snapshot.comments[0];
    expect(note && resolvedAfter(snapshot, note)).toBeNull();
  });

  it('leaves the author out of the colleagues list', () => {
    const snapshot = map({
      comments: [comment('31', 'x'), comment('32', 'y', { author: COLLEAGUE })],
    });
    const note = snapshot.comments[0];
    expect(note && noteInputFor(snapshot, note).colleagues).toEqual(['Priya Shah']);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/domain/jsm-map.test.ts`
Expected: FAIL, `Cannot find module '../../src/domain/jsm-map'`.

- [ ] **Step 3: Write the mapping**

`apps/forge/src/domain/jsm-map.ts`:
```ts
import {
  type Actor,
  adfToText,
  type NoteInput,
  type Organization,
  type Person,
  type RawEvent,
  type RequestPeople,
} from '@earshot/engine';

/** The parts of Jira and JSM REST replies Earshot reads (checked on the development site). */
export interface RawUser {
  accountId: string;
  displayName?: string;
  accountType?: string;
}

export interface RawIssue {
  id: string;
  key: string;
  fields: Record<string, unknown>;
  /** Field ID to field name, from `expand=names`. */
  names: Record<string, string>;
}

export interface RawHistoryItem {
  field: string;
  from: string | null;
  to: string | null;
  fromString: string | null;
  toString: string | null;
}

export interface RawHistory {
  id: string;
  created: string;
  author?: RawUser;
  items: RawHistoryItem[];
}

export interface RawComment {
  id: string;
  author?: RawUser;
  body: unknown;
  created: string;
  updated?: string;
  jsdPublic?: boolean;
}

export interface RawStatus {
  status: string;
  statusDate: { iso8601: string };
}

export interface RawRequest {
  issue: RawIssue;
  /** Changelog, oldest first (`/issue/{key}/changelog`). */
  histories: RawHistory[];
  /** Comments, oldest first (`/issue/{key}/comment?orderBy=created`). */
  comments: RawComment[];
  /** Customer-facing status history, newest first, one entry per transition (servicedeskapi). */
  statuses: RawStatus[];
  /** Notes Earshot saw being changed to public (findings cleared as made_public). */
  madePublic: Set<string>;
}

export interface NoteRecord {
  id: string;
  actor: Actor;
  isPublic: boolean;
  text: string;
  created: string;
  updated: string;
}

/** Everything the services need about one request, already in engine terms. */
export interface RequestSnapshot {
  issueId: string;
  issueKey: string;
  projectKey: string;
  summary: string;
  done: boolean;
  resolvedAt: string | null;
  people: RequestPeople;
  events: RawEvent[];
  comments: NoteRecord[];
  /** Display names of support-side people and bots on the request. */
  supportNames: string[];
}

export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

const iso = (value: string) => {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? value : new Date(ms).toISOString();
};

const isUser = (value: unknown): value is RawUser =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { accountId?: unknown }).accountId === 'string';

const person = (user: RawUser): Person => ({
  accountId: user.accountId,
  displayName: user.displayName ?? 'Unknown',
});

function fieldByName(issue: RawIssue, name: string): unknown {
  const id = Object.keys(issue.names).find((key) => issue.names[key] === name);
  return id === undefined ? undefined : issue.fields[id];
}

/** Who someone is on this request: apps are support-side bots; customers are the people it serves. */
export function actorOf(user: RawUser | null | undefined, customers: Set<string>): Actor {
  const accountId = user?.accountId ?? 'unknown';
  const displayName = user?.displayName ?? 'Unknown';
  if (user?.accountType === 'app') {
    const kind = /automation/i.test(displayName)
      ? 'automation'
      : /\bagent\b|rovo/i.test(displayName)
        ? 'agent'
        : 'app';
    return { accountId, displayName, kind, side: 'support' };
  }
  const side =
    user?.accountType === 'customer' || customers.has(accountId) ? 'customer' : 'support';
  return { accountId, displayName, kind: 'human', side };
}

const split = (value: string | null) =>
  (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');

function peopleOf(issue: RawIssue): RequestPeople {
  const reporterField = issue.fields.reporter;
  const reporter = isUser(reporterField)
    ? person(reporterField)
    : { accountId: 'unknown', displayName: 'Unknown' };
  const participantsField = fieldByName(issue, 'Request participants');
  const participants = Array.isArray(participantsField)
    ? participantsField.filter(isUser).map(person)
    : [];
  const organizationsField = fieldByName(issue, 'Organizations');
  const organizations: Organization[] = Array.isArray(organizationsField)
    ? organizationsField.flatMap((o: { id?: unknown; name?: unknown }) =>
        (typeof o.id === 'string' || typeof o.id === 'number') && typeof o.name === 'string'
          ? [{ id: String(o.id), name: o.name }]
          : [],
      )
    : [];
  return { reporter, participants, organizations };
}

function historyEvents(raw: RawRequest, customers: Set<string>): RawEvent[] {
  const statusItems = raw.histories.flatMap((h) => h.items.filter((i) => i.field === 'status'));
  const customerNames = [...raw.statuses].reverse().map((s) => s.status);
  // One servicedeskapi entry per transition: pair them by order when the counts agree.
  const paired = customerNames.length === statusItems.length;
  const events: RawEvent[] = [];
  let done = false;
  let statusIndex = 0;
  for (const history of raw.histories) {
    const actor = actorOf(history.author, customers);
    const at = iso(history.created);
    const wasDone = done;
    for (const item of history.items) {
      if (item.field === 'resolution') done = item.to !== null && item.to !== '';
    }
    for (const [n, item] of history.items.entries()) {
      const id = `h:${history.id}:${n}`;
      if (item.field === 'status') {
        const i = statusIndex++;
        const internal = item.toString ?? 'Unknown';
        events.push({
          id,
          at,
          actor,
          type: 'status',
          to: internal,
          customerFrom: paired ? (customerNames[i - 1] ?? null) : item.fromString,
          customerTo: paired ? (customerNames[i] ?? internal) : internal,
          done,
          wasDone,
        });
      } else if (item.field === 'Request participants') {
        const before = new Set(split(item.from));
        const ids = split(item.to);
        const names = split(item.toString);
        const added = ids.flatMap((accountId, k) =>
          before.has(accountId)
            ? []
            : [
                {
                  accountId,
                  displayName: names.length === ids.length ? (names[k] ?? 'Unknown') : 'Unknown',
                },
              ],
        );
        if (added.length > 0) events.push({ id, at, actor, type: 'participant_added', added });
      } else if (item.field === 'Organizations') {
        const before = new Set(item.from?.match(/\d+/g) ?? []);
        const ids = item.to?.match(/\d+/g) ?? [];
        const names = split(item.toString);
        ids.forEach((orgId, k) => {
          if (before.has(orgId)) return;
          const name =
            names.length === ids.length ? (names[k] ?? 'an organization') : 'an organization';
          events.push({
            id: `${id}:${orgId}`,
            at,
            actor,
            type: 'organization_added',
            organization: { id: orgId, name },
          });
        });
      }
    }
  }
  return events;
}

/** Maps the REST replies for one request to a snapshot in engine terms. */
export function mapSnapshot(raw: RawRequest): RequestSnapshot {
  const { issue } = raw;
  const people = peopleOf(issue);
  const customers = new Set([
    people.reporter.accountId,
    ...people.participants.map((p) => p.accountId),
  ]);
  const comments: NoteRecord[] = raw.comments.map((c) => ({
    id: c.id,
    actor: actorOf(c.author, customers),
    isPublic: c.jsdPublic !== false,
    text: adfToText(c.body),
    created: iso(c.created),
    updated: iso(c.updated ?? c.created),
  }));
  const creator = isUser(issue.fields.creator) ? issue.fields.creator : null;
  const created: RawEvent = {
    id: `created:${issue.id}`,
    at: iso(String(issue.fields.created ?? '')),
    actor: actorOf(creator, customers),
    type: 'created',
    channel:
      creator?.accountType === 'customer' || creator?.accountId === people.reporter.accountId
        ? 'portal'
        : 'other',
  };
  const commentEvents: RawEvent[] = comments.map((c) => {
    const madePublic = c.isPublic && raw.madePublic.has(c.id);
    return {
      id: `c:${c.id}`,
      at: madePublic ? c.updated : c.created,
      actor: c.actor,
      type: 'comment',
      commentId: c.id,
      isPublic: c.isPublic,
      ...(madePublic ? { madePublic: true } : {}),
      text: c.text,
    };
  });
  const status = issue.fields.status as { statusCategory?: { key?: string } } | undefined;
  const resolved = issue.fields.resolutiondate;
  const assignee = isUser(issue.fields.assignee) ? issue.fields.assignee : null;
  const supportNames = [
    ...new Set(
      [...comments.map((c) => c.actor), ...(assignee ? [actorOf(assignee, customers)] : [])]
        .filter((a) => a.side === 'support' && a.accountId !== 'unknown')
        .map((a) => a.displayName),
    ),
  ];
  const project = issue.fields.project as { key?: string } | undefined;
  return {
    issueId: issue.id,
    issueKey: issue.key,
    projectKey: project?.key ?? issue.key.slice(0, issue.key.lastIndexOf('-')),
    summary: typeof issue.fields.summary === 'string' ? issue.fields.summary : '',
    done: status?.statusCategory?.key === 'done',
    resolvedAt: typeof resolved === 'string' ? iso(resolved) : null,
    people,
    events: [created, ...commentEvents, ...historyEvents(raw, customers)],
    comments,
    supportNames,
  };
}

/** Minutes from the note to the resolution when no support reply was made public in between. */
export function resolvedAfter(snapshot: RequestSnapshot, note: NoteRecord): number | null {
  if (!snapshot.done || snapshot.resolvedAt === null) return null;
  const from = Date.parse(note.created);
  const to = Date.parse(snapshot.resolvedAt);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return null;
  const replied = snapshot.comments.some((c) => {
    const at = Date.parse(c.created);
    return c.isPublic && c.actor.side === 'support' && at > from && at <= to;
  });
  return replied ? null : Math.round((to - from) / 60_000);
}

export function noteInputFor(snapshot: RequestSnapshot, note: NoteRecord): NoteInput {
  return {
    text: note.text,
    authorKind: note.actor.kind,
    reporter: snapshot.people.reporter,
    participants: snapshot.people.participants,
    colleagues: snapshot.supportNames.filter((name) => name !== note.actor.displayName),
    projectKey: snapshot.projectKey,
    resolvedAfterMinutes: resolvedAfter(snapshot, note),
  };
}
```

- [ ] **Step 4: Run the mapping tests**

Run: `npx vitest run apps/forge/test/domain/jsm-map.test.ts`
Expected: PASS (13 tests).

- [ ] **Step 5: Say in the timeline that status names are today's names (s0 answer 1)**

In `packages/engine/test/timeline.test.ts`, change the expected title:
```ts
      title: 'Status shown to the customer: Resolved (by its customer-facing name today)',
```
Run: `npx vitest run packages/engine/test/timeline.test.ts`
Expected: FAIL, the received title is `Status shown to the customer: Resolved`.

In `packages/engine/src/timeline.ts`, in `summarize`, case `'status'`, change the title to:
```ts
          title: `Status shown to the customer: ${event.customerTo} (by its customer-facing name today)`,
```
Run: `npx vitest run packages/engine/test/timeline.test.ts`
Expected: PASS.

- [ ] **Step 6: Run the whole check**

Run: `npm run check`
Expected: lint and build clean, 93 tests pass.

- [ ] **Step 7: Commit**

```bash
git add apps/forge/src/domain/jsm-map.ts apps/forge/test/fixtures.ts apps/forge/test/domain/jsm-map.test.ts packages/engine/src/timeline.ts packages/engine/test/timeline.test.ts
git commit -m "feat(forge): map Jira and JSM replies to engine events

The timeline now says customer-facing status names are today's names,
because the service desk API renames old history entries.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Ports, fakes and busy inside, silent outside

**Files:**
- Create: `apps/forge/src/ports.ts`, `apps/forge/src/services/errors.ts`, `apps/forge/src/services/findings.ts`, `apps/forge/src/services/silent.ts`
- Test: `apps/forge/test/fakes.ts`, `apps/forge/test/services/silent.test.ts`

**Interfaces:**
- Consumes: Task 2 (`FindingRow`, `silentFinding`, `silentId`, `withStatus`, `toProperty`, settings types), Task 3 (`RequestSnapshot`, `mapSnapshot`, fixtures), engine `detectSilent`, `LlmAnswer`, `LlmRequest`.
- Produces:
  - `Identity = 'app' | 'user'` and the ports `Logger {info, warn}`, `Clock {now}`, `FindingStore {get, forIssue, openInProject(projectKey, sinceIso), madePublicComments(issueKey), save, deleteOlderThan(iso)}`, `CachePort {get(hash) → LlmAnswer | null | undefined, set(hash, answer, now)}`, `UsagePort {count(day), increment(day)}`, `SettingsPort {project, saveProject, global, saveGlobal, health, saveHealth}`, `LlmPort {complete(request) → string}`, `ConfirmJob {issueKey, commentId}`, `QueuePort {pushConfirm}`, `LiveEvent {issueId, findingId}`, `RealtimePort {publish}`, `RequestPort {load(issueKey, identity) → RequestSnapshot | null}`, `PosterPort {postPublic(issueKey, text) → commentId}`, `VisibleIssue {key, summary, done}`, `SearchPort {visible(keys) → Map, openRequests(limit) → keys}`, `PropertyPort {set}`, `ServiceProject {key, name}`, `ProjectsPort {serviceProjects}`, and `Deps` holding one of each.
  - `UserError`, `NOT_VISIBLE`, `NOT_OPEN`, `errorName(error)`.
  - `syncIssue(issueKey, issueId, changedId, deps)`, `saveAndSync(row, issueId, deps)`, `noteRulesOnly(why, deps)`.
  - `refreshSilent(snapshot, deps) → FindingRow | null`.
  - Test fakes (`test/fakes.ts`, which also re-exports `test/fixtures.ts`): `MemoryFindings`, `Fakes` (the `deps` plus every recorded side effect: `findings, requests, hidden, cache, usage, settings, llmCalls, llmReply, queued, published, posted, properties, openKeys, clock, logs`), `makeFakes()`, `addRequest(f, overrides?) → RequestFixture`.

- [ ] **Step 1: Write the fakes and the failing tests**

The fakes build each snapshot with the real `mapSnapshot`, so every service test also exercises the mapping. A request in `hidden` behaves like one the viewer cannot see.

`apps/forge/test/fakes.ts`:
```ts
import type { LlmAnswer, LlmRequest } from '@earshot/engine';
import type { EarshotProperty, FindingRow } from '../src/domain/finding';
import { mapSnapshot, type RawRequest, type RequestSnapshot } from '../src/domain/jsm-map';
import {
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_HEALTH,
  DEFAULT_PROJECT_SETTINGS,
  type GlobalSettings,
  type Health,
  type ProjectSettings,
} from '../src/domain/settings';
import type {
  ConfirmJob,
  Deps,
  FindingStore,
  Identity,
  LiveEvent,
  VisibleIssue,
} from '../src/ports';

import { comment, fixture, NOW, type RequestFixture } from './fixtures';

export * from './fixtures';

export class MemoryFindings implements FindingStore {
  rows = new Map<string, FindingRow>();
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
  async forIssue(issueKey: string) {
    return [...this.rows.values()].filter((r) => r.issueKey === issueKey);
  }
  async openInProject(projectKey: string, sinceIso: string) {
    return [...this.rows.values()].filter(
      (r) =>
        r.projectKey === projectKey &&
        r.status === 'open' &&
        (r.kind === 'silent_outside' || r.createdAt >= sinceIso),
    );
  }
  async madePublicComments(issueKey: string) {
    return new Set(
      [...this.rows.values()]
        .filter((r) => r.issueKey === issueKey && r.clearReason === 'made_public')
        .map((r) => String(r.commentId)),
    );
  }
  async save(row: FindingRow) {
    this.rows.set(row.id, row);
  }
  async deleteOlderThan(iso: string) {
    let n = 0;
    for (const [id, row] of this.rows) {
      if (row.createdAt < iso) {
        this.rows.delete(id);
        n += 1;
      }
    }
    return n;
  }
}

export interface Fakes {
  deps: Deps;
  findings: MemoryFindings;
  requests: Map<string, RequestFixture>;
  /** Requests the calling user cannot see (load as 'user' and search.visible skip them). */
  hidden: Set<string>;
  cache: Map<string, LlmAnswer | null>;
  usage: Map<string, number>;
  settings: { project: Map<string, ProjectSettings>; global: GlobalSettings; health: Health };
  llmCalls: LlmRequest[];
  llmReply: { value: string | Error };
  queued: ConfirmJob[];
  published: LiveEvent[];
  posted: { issueKey: string; text: string }[];
  properties: Map<string, EarshotProperty>;
  openKeys: string[];
  clock: { now: string };
  logs: { level: string; message: string; data?: Record<string, unknown> }[];
}

export function makeFakes(): Fakes {
  const findings = new MemoryFindings();
  const f: Omit<Fakes, 'deps'> = {
    findings,
    requests: new Map(),
    hidden: new Set(),
    cache: new Map(),
    usage: new Map(),
    settings: {
      project: new Map(),
      global: { ...DEFAULT_GLOBAL_SETTINGS },
      health: DEFAULT_HEALTH,
    },
    llmCalls: [],
    llmReply: { value: '{"verdict":"customer","quote":"your laptop"}' },
    queued: [],
    published: [],
    posted: [],
    properties: new Map(),
    openKeys: [],
    clock: { now: NOW },
    logs: [],
  };
  let nextComment = 90000;
  const deps: Deps = {
    log: {
      info: (message, data) => f.logs.push({ level: 'info', message, data }),
      warn: (message, data) => f.logs.push({ level: 'warn', message, data }),
    },
    clock: { now: () => f.clock.now },
    findings,
    cache: {
      get: async (hash) => (f.cache.has(hash) ? (f.cache.get(hash) ?? null) : undefined),
      set: async (hash, answer) => {
        f.cache.set(hash, answer);
      },
    },
    usage: {
      count: async (day) => f.usage.get(day) ?? 0,
      increment: async (day) => {
        f.usage.set(day, (f.usage.get(day) ?? 0) + 1);
      },
    },
    settings: {
      project: async (key) => f.settings.project.get(key) ?? DEFAULT_PROJECT_SETTINGS,
      saveProject: async (key, value) => {
        f.settings.project.set(key, value);
      },
      global: async () => f.settings.global,
      saveGlobal: async (value) => {
        f.settings.global = value;
      },
      health: async () => f.settings.health,
      saveHealth: async (value) => {
        f.settings.health = value;
      },
    },
    llm: {
      complete: async (request) => {
        f.llmCalls.push(request);
        if (f.llmReply.value instanceof Error) throw f.llmReply.value;
        return f.llmReply.value;
      },
    },
    queue: {
      pushConfirm: async (job) => {
        f.queued.push(job);
      },
    },
    realtime: {
      publish: async (event) => {
        f.published.push(event);
      },
    },
    requests: {
      load: async (issueKey: string, identity: Identity): Promise<RequestSnapshot | null> => {
        const raw = f.requests.get(issueKey);
        if (!raw || (identity === 'user' && f.hidden.has(issueKey))) return null;
        const request: RawRequest = {
          ...raw,
          madePublic: await findings.madePublicComments(issueKey),
        };
        return mapSnapshot(request);
      },
    },
    poster: {
      postPublic: async (issueKey, text) => {
        f.posted.push({ issueKey, text });
        const raw = f.requests.get(issueKey);
        nextComment += 1;
        const id = String(nextComment);
        raw?.comments.push(comment(id, text, { isPublic: true, created: NOW }));
        return id;
      },
    },
    search: {
      visible: async (keys) => {
        const map = new Map<string, VisibleIssue>();
        for (const key of keys) {
          const raw = f.requests.get(key);
          if (!raw || f.hidden.has(key)) continue;
          const status = raw.issue.fields.status as { statusCategory?: { key?: string } };
          map.set(key, {
            key,
            summary: String(raw.issue.fields.summary ?? ''),
            done: status?.statusCategory?.key === 'done',
          });
        }
        return map;
      },
      openRequests: async (limit) => f.openKeys.slice(0, limit),
    },
    property: {
      set: async (issueKey, value) => {
        f.properties.set(issueKey, value);
      },
    },
    projects: {
      serviceProjects: async () => [{ key: 'HR', name: 'Human Resources' }],
    },
  };
  // The same object the closures above read, so a test can reassign any field.
  return Object.assign(f, { deps });
}

/** Adds a request to the fakes and returns its fixture so a test can change it later. */
export function addRequest(f: Fakes, overrides: Partial<RequestFixture> = {}): RequestFixture {
  const raw = fixture(overrides);
  f.requests.set(raw.issue.key, raw);
  return raw;
}
```

`apps/forge/test/services/silent.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { silentId } from '../../src/domain/finding';
import { refreshSilent } from '../../src/services/silent';
import { addRequest, COLLEAGUE, CUSTOMER, comment, type Fakes, makeFakes } from '../fakes';

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
});

/** The customer asked on Tuesday 1 December; the team wrote two internal notes since. */
const quietRequest = () =>
  addRequest(f, {
    comments: [
      comment('201', 'Any update on my laptop?', {
        author: CUSTOMER,
        isPublic: true,
        created: '2026-12-01T09:00:00.000+0000',
      }),
      comment('202', 'Waiting on the vendor.', {
        author: COLLEAGUE,
        created: '2026-12-02T09:00:00.000+0000',
      }),
      comment('203', 'Vendor says next week.', { created: '2026-12-03T09:00:00.000+0000' }),
    ],
  });

describe('refreshSilent', () => {
  it('flags a request the team is busy on while the customer hears nothing', async () => {
    quietRequest();
    const snapshot = await f.deps.requests.load('HR-1', 'app');
    const row = snapshot && (await refreshSilent(snapshot, f.deps));
    expect(row).toMatchObject({ id: 's:HR-1', status: 'open' });
    expect(f.properties.get('HR-1')?.silentOutside).toBe('true');
  });

  it('keeps a dismissed flag dismissed until the customer writes again', async () => {
    const raw = quietRequest();
    const snapshot = await f.deps.requests.load('HR-1', 'app');
    if (!snapshot) throw new Error('no snapshot');
    const row = await refreshSilent(snapshot, f.deps);
    if (row) f.findings.rows.set(row.id, { ...row, status: 'dismissed', dismissReason: 'other' });
    await refreshSilent(snapshot, f.deps);
    expect(f.findings.rows.get(silentId('HR-1'))?.status).toBe('dismissed');

    raw.comments.push(
      comment('204', 'Hello? Still nothing.', {
        author: CUSTOMER,
        isPublic: true,
        created: '2026-12-04T09:00:00.000+0000',
      }),
      comment('205', 'Chasing vendor.', { created: '2026-12-07T09:00:00.000+0000' }),
      comment('206', 'Vendor replied.', { created: '2026-12-08T09:00:00.000+0000' }),
    );
    f.clock.now = '2026-12-14T12:00:00.000Z';
    const later = await f.deps.requests.load('HR-1', 'app');
    if (later) await refreshSilent(later, f.deps);
    expect(f.findings.rows.get(silentId('HR-1'))?.status).toBe('open');
  });

  it('clears the flag once someone replies to the customer', async () => {
    const raw = quietRequest();
    let snapshot = await f.deps.requests.load('HR-1', 'app');
    if (snapshot) await refreshSilent(snapshot, f.deps);
    raw.comments.push(
      comment('207', 'Hi Maria, the part arrives Monday.', {
        isPublic: true,
        created: '2026-12-09T09:00:00.000+0000',
      }),
    );
    snapshot = await f.deps.requests.load('HR-1', 'app');
    if (snapshot) await refreshSilent(snapshot, f.deps);
    expect(f.findings.rows.get(silentId('HR-1'))).toMatchObject({
      status: 'cleared',
      clearReason: 'not_silent',
    });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/services/silent.test.ts`
Expected: FAIL, `Cannot find module '../../src/services/silent'`.

- [ ] **Step 3: Write the ports and the services**

`apps/forge/src/ports.ts`:
```ts
import type { LlmAnswer, LlmRequest } from '@earshot/engine';
import type { EarshotProperty, FindingRow } from './domain/finding';
import type { RequestSnapshot } from './domain/jsm-map';
import type { GlobalSettings, Health, ProjectSettings } from './domain/settings';

/** Background work runs as the app; a person's request runs as that person. */
export type Identity = 'app' | 'user';

export interface Logger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
}

export interface Clock {
  /** ISO 8601, UTC. */
  now(): string;
}

export interface FindingStore {
  get(id: string): Promise<FindingRow | null>;
  forIssue(issueKey: string): Promise<FindingRow[]>;
  /** Open silent-outside findings, and open unseen-reply findings created since `sinceIso`. */
  openInProject(projectKey: string, sinceIso: string): Promise<FindingRow[]>;
  /** Comment IDs of notes Earshot saw being changed to public. */
  madePublicComments(issueKey: string): Promise<Set<string>>;
  save(row: FindingRow): Promise<void>;
  deleteOlderThan(iso: string): Promise<number>;
}

export interface CachePort {
  /** undefined: not cached; null: the model's reply was unusable. */
  get(hash: string): Promise<LlmAnswer | null | undefined>;
  set(hash: string, answer: LlmAnswer | null, now: string): Promise<void>;
}

export interface UsagePort {
  count(day: string): Promise<number>;
  increment(day: string): Promise<void>;
}

export interface SettingsPort {
  project(projectKey: string): Promise<ProjectSettings>;
  saveProject(projectKey: string, settings: ProjectSettings): Promise<void>;
  global(): Promise<GlobalSettings>;
  saveGlobal(settings: GlobalSettings): Promise<void>;
  health(): Promise<Health>;
  saveHealth(health: Health): Promise<void>;
}

export interface LlmPort {
  complete(request: LlmRequest): Promise<string>;
}

export interface ConfirmJob {
  issueKey: string;
  commentId: string;
}

export interface QueuePort {
  pushConfirm(job: ConfirmJob): Promise<void>;
}

export interface LiveEvent {
  issueId: string;
  findingId: string;
}

export interface RealtimePort {
  publish(event: LiveEvent): Promise<void>;
}

export interface RequestPort {
  /** null when the request does not exist, is not a service request, or the identity cannot see it. */
  load(issueKey: string, identity: Identity): Promise<RequestSnapshot | null>;
}

export interface PosterPort {
  /** Posts a public reply as the calling user; returns the new comment ID. */
  postPublic(issueKey: string, text: string): Promise<string>;
}

export interface VisibleIssue {
  key: string;
  summary: string;
  done: boolean;
}

export interface SearchPort {
  /** The requests among `keys` that the calling user can see. */
  visible(keys: string[]): Promise<Map<string, VisibleIssue>>;
  /** Keys of open service requests, most recently updated first (as the app). */
  openRequests(limit: number): Promise<string[]>;
}

export interface PropertyPort {
  set(issueKey: string, value: EarshotProperty): Promise<void>;
}

export interface ServiceProject {
  key: string;
  name: string;
}

export interface ProjectsPort {
  /** Service projects the calling user can see. */
  serviceProjects(): Promise<ServiceProject[]>;
}

export interface Deps {
  log: Logger;
  clock: Clock;
  findings: FindingStore;
  cache: CachePort;
  usage: UsagePort;
  settings: SettingsPort;
  llm: LlmPort;
  queue: QueuePort;
  realtime: RealtimePort;
  requests: RequestPort;
  poster: PosterPort;
  search: SearchPort;
  property: PropertyPort;
  projects: ProjectsPort;
}
```

`apps/forge/src/services/errors.ts`:
```ts
/** An error whose message is safe and useful to show the person who caused it. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserError';
  }
}

export const NOT_VISIBLE = 'Earshot shows nothing here: you cannot see this request.';
export const NOT_OPEN = 'This warning is no longer open. Refresh the panel.';

/** The error's name only: messages can carry request text, which logs must not. */
export const errorName = (error: unknown) => (error instanceof Error ? error.name : typeof error);
```

`apps/forge/src/services/findings.ts`:
```ts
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
```

`apps/forge/src/services/silent.ts`:
```ts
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
```

- [ ] **Step 4: Run the tests and the whole check**

Run: `npx vitest run apps/forge/test/services/silent.test.ts`
Expected: PASS (3 tests).

Run: `npm run check`
Expected: lint and build clean, 96 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/forge/src/ports.ts apps/forge/src/services apps/forge/test/fakes.ts apps/forge/test/services
git commit -m "feat(forge): ports, test fakes and busy inside, silent outside

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Note triage from the comment and resolution triggers

**Files:**
- Create: `apps/forge/src/services/notes.ts`
- Test: `apps/forge/test/services/notes.test.ts`

**Interfaces:**
- Consumes: Task 4 (`Deps`, `saveAndSync`, `noteRulesOnly`, `refreshSilent`), Task 3 (`noteInputFor`), Task 2 (`unseenFinding`, `unseenId`, `withStatus`, `contentHash`), engine `scoreNote`, `decide`, `RESOLVE_WINDOW_MINUTES`.
- Produces:
  - `NoteOutcome = 'not-a-request' | 'not-found' | 'public' | 'customer' | 'unchanged' | 'dropped' | 'queued' | 'skipped' | 'finding' | 'cleared'`, `LlmPolicy = 'queue' | 'skip'`.
  - `applyDecision(snapshot, note, decision, hash, previous, deps) → NoteOutcome`.
  - `assessNote(snapshot, commentId, deps, llm = 'queue') → NoteOutcome`.
  - `onComment({issueKey, commentId}, deps)`, `onCommentRemoved({issueKey | null, commentId}, deps)`, `onResolved(issueKey, deps) → number of notes re-scored`.

Notes used by the tests, with what the Plan 1 rules make of them (reporter Maria Lopez): the long "Hi Maria, I have reset your password…" note scores 70 (finding); "Hi Maria, your laptop is ready." scores 40 (language model), and 60 (finding) when the request is resolved within 10 minutes; "Checked the logs, disk is failing…" drops.

- [ ] **Step 1: Write the failing tests**

`apps/forge/test/services/notes.test.ts`:
```ts
import { EVIDENCE_MAX } from '@earshot/engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { unseenId } from '../../src/domain/finding';
import { onComment, onCommentRemoved, onResolved } from '../../src/services/notes';
import { addRequest, COLLEAGUE, CUSTOMER, comment, type Fakes, issue, makeFakes } from '../fakes';

export const FINDING_TEXT =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';
export const BORDERLINE_TEXT = 'Hi Maria, your laptop is ready.';
export const TEAM_TEXT = 'Checked the logs, disk is failing. Ordering a replacement.';

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
});

describe('onComment', () => {
  it('saves a finding, indexes the request and tells open panels', async () => {
    addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    expect(await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps)).toBe('finding');
    expect(f.findings.rows.get('u:101')).toMatchObject({
      status: 'open',
      verdict: 'likely',
      mode: 'hybrid',
    });
    expect(f.properties.get('HR-1')).toEqual({
      unseen: 'true',
      silentOutside: 'false',
      openFindings: 1,
    });
    expect(f.published).toContainEqual({ issueId: '10001', findingId: 'u:101' });
  });

  it('keeps note text out of the finding beyond the evidence quote', async () => {
    addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    const row = f.findings.rows.get('u:101');
    expect(row?.evidence.length).toBeLessThanOrEqual(EVIDENCE_MAX);
    expect(JSON.stringify(f.published)).not.toContain('password');
  });

  it('queues borderline notes for the language model', async () => {
    addRequest(f, { comments: [comment('102', BORDERLINE_TEXT)] });
    expect(await onComment({ issueKey: 'HR-1', commentId: '102' }, f.deps)).toBe('queued');
    expect(f.queued).toEqual([{ issueKey: 'HR-1', commentId: '102' }]);
  });

  it('decides on rules alone when the language model is switched off, and says so', async () => {
    f.settings.global = { llmEnabled: false, dailyCap: 200 };
    addRequest(f, { comments: [comment('102', BORDERLINE_TEXT)] });
    expect(await onComment({ issueKey: 'HR-1', commentId: '102' }, f.deps)).toBe('dropped');
    expect(f.queued).toEqual([]);
    expect(f.settings.health.lastRulesOnly).toEqual({ why: 'off', at: f.clock.now });
  });

  it('ignores team notes, public replies and customer comments', async () => {
    addRequest(f, {
      comments: [
        comment('103', TEAM_TEXT, { author: COLLEAGUE }),
        comment('104', FINDING_TEXT, { isPublic: true }),
        comment('105', 'Any news?', { author: CUSTOMER, isPublic: true }),
      ],
    });
    expect(await onComment({ issueKey: 'HR-1', commentId: '103' }, f.deps)).toBe('dropped');
    expect(await onComment({ issueKey: 'HR-1', commentId: '104' }, f.deps)).toBe('public');
    expect(await onComment({ issueKey: 'HR-1', commentId: '105' }, f.deps)).toBe('public');
    expect(f.findings.rows.size).toBe(0);
  });

  it('does nothing for an issue that is not a service request', async () => {
    expect(await onComment({ issueKey: 'DEV-9', commentId: '1' }, f.deps)).toBe('not-a-request');
  });

  it('clears the warning when the note is made public', async () => {
    const raw = addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    raw.comments[0] = { ...raw.comments[0], jsdPublic: true } as (typeof raw.comments)[0];
    expect(await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps)).toBe('cleared');
    expect(f.findings.rows.get('u:101')).toMatchObject({
      status: 'cleared',
      clearReason: 'made_public',
    });
    expect(f.properties.get('HR-1')?.unseen).toBe('false');
  });

  it('does not reopen a dismissed note that did not change', async () => {
    addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    const row = f.findings.rows.get('u:101');
    if (row) f.findings.rows.set('u:101', { ...row, status: 'dismissed', dismissReason: 'other' });
    expect(await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps)).toBe('unchanged');
    expect(f.findings.rows.get('u:101')?.status).toBe('dismissed');
  });
});

describe('onCommentRemoved', () => {
  it('clears the warning of a deleted note even when the event has no issue', async () => {
    const raw = addRequest(f, { comments: [comment('101', FINDING_TEXT)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
    raw.comments.length = 0;
    expect(await onCommentRemoved({ issueKey: null, commentId: '101' }, f.deps)).toBe('cleared');
    expect(f.findings.rows.get(unseenId('101'))).toMatchObject({ clearReason: 'deleted' });
  });

  it('ignores a deleted comment Earshot never saw', async () => {
    expect(await onCommentRemoved({ issueKey: null, commentId: '999' }, f.deps)).toBe('not-found');
  });
});

describe('onResolved', () => {
  it('re-scores notes posted just before the request was resolved', async () => {
    f.settings.global = { llmEnabled: false, dailyCap: 200 };
    addRequest(f, {
      issue: issue('HR-1', {
        status: { name: 'Resolved', statusCategory: { key: 'done' } },
        resolutiondate: '2026-12-09T09:04:00.000+0000',
      }),
      comments: [comment('102', BORDERLINE_TEXT, { created: '2026-12-09T09:00:00.000+0000' })],
    });
    expect(await onResolved('HR-1', f.deps)).toBe(1);
    expect(f.findings.rows.get('u:102')).toMatchObject({ status: 'open', verdict: 'likely' });
  });

  it('leaves older notes alone', async () => {
    addRequest(f, {
      issue: issue('HR-1', {
        status: { name: 'Resolved', statusCategory: { key: 'done' } },
        resolutiondate: '2026-12-09T12:00:00.000+0000',
      }),
      comments: [comment('102', BORDERLINE_TEXT, { created: '2026-12-09T09:00:00.000+0000' })],
    });
    expect(await onResolved('HR-1', f.deps)).toBe(0);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/services/notes.test.ts`
Expected: FAIL, `Cannot find module '../../src/services/notes'`.

- [ ] **Step 3: Write the triage service**

`apps/forge/src/services/notes.ts`:
```ts
import { type Decision, decide, RESOLVE_WINDOW_MINUTES, scoreNote } from '@earshot/engine';
import {
  type ClearReason,
  type FindingRow,
  unseenFinding,
  unseenId,
  withStatus,
} from '../domain/finding';
import { contentHash } from '../domain/hash';
import { type NoteRecord, noteInputFor, type RequestSnapshot } from '../domain/jsm-map';
import type { Deps } from '../ports';
import { noteRulesOnly, saveAndSync } from './findings';
import { refreshSilent } from './silent';

export type NoteOutcome =
  | 'not-a-request'
  | 'not-found'
  | 'public'
  | 'customer'
  | 'unchanged'
  | 'dropped'
  | 'queued'
  | 'skipped'
  | 'finding'
  | 'cleared';

/** 'queue': borderline notes go to the language model queue; 'skip': leave them for the trigger. */
export type LlmPolicy = 'queue' | 'skip';

async function clear(
  previous: FindingRow | null,
  reason: ClearReason,
  snapshot: RequestSnapshot,
  deps: Deps,
  otherwise: NoteOutcome,
): Promise<NoteOutcome> {
  if (previous?.status !== 'open') return otherwise;
  await saveAndSync(
    withStatus(previous, { status: 'cleared', clearReason: reason }, deps.clock.now()),
    snapshot.issueId,
    deps,
  );
  return 'cleared';
}

/** Saves a finding for the note, or clears an open one the new decision no longer supports. */
export async function applyDecision(
  snapshot: RequestSnapshot,
  note: NoteRecord,
  decision: Decision,
  hash: string,
  previous: FindingRow | null,
  deps: Deps,
): Promise<NoteOutcome> {
  if (!decision.finding) return clear(previous, 'rescored', snapshot, deps, 'dropped');
  const row = unseenFinding({
    issueKey: snapshot.issueKey,
    commentId: note.id,
    decision,
    authorKind: note.actor.kind,
    contentHash: hash,
    now: deps.clock.now(),
    previous,
  });
  await saveAndSync(row, snapshot.issueId, deps);
  return 'finding';
}

/** Scores one comment of the request and records the result (spec §7.3, hero flow). */
export async function assessNote(
  snapshot: RequestSnapshot,
  commentId: string,
  deps: Deps,
  llm: LlmPolicy = 'queue',
): Promise<NoteOutcome> {
  const previous = await deps.findings.get(unseenId(commentId));
  const note = snapshot.comments.find((c) => c.id === commentId);
  if (!note) return clear(previous, 'deleted', snapshot, deps, 'not-found');
  if (note.isPublic) return clear(previous, 'made_public', snapshot, deps, 'public');
  if (note.actor.side === 'customer') return 'customer';
  const hash = contentHash(note.text);
  if (previous && previous.status !== 'open' && previous.contentHash === hash) return 'unchanged';
  const rule = scoreNote(noteInputFor(snapshot, note));
  if (rule.route !== 'llm') {
    return applyDecision(
      snapshot,
      note,
      decide(rule, { status: 'not-needed' }),
      hash,
      previous,
      deps,
    );
  }
  const global = await deps.settings.global();
  if (!global.llmEnabled) {
    await noteRulesOnly('off', deps);
    const decision = decide(rule, { status: 'unavailable', why: 'off' });
    return applyDecision(snapshot, note, decision, hash, previous, deps);
  }
  if (llm === 'skip') return 'skipped';
  await deps.queue.pushConfirm({ issueKey: snapshot.issueKey, commentId });
  return 'queued';
}

/** Trigger: a comment was created (or, if Jira sends it, edited). */
export async function onComment(
  input: { issueKey: string; commentId: string },
  deps: Deps,
): Promise<NoteOutcome> {
  const snapshot = await deps.requests.load(input.issueKey, 'app');
  if (!snapshot) return 'not-a-request';
  const outcome = await assessNote(snapshot, input.commentId, deps);
  await refreshSilent(snapshot, deps);
  return outcome;
}

/** Trigger: a comment was deleted. The event may lack the issue; the finding knows it. */
export async function onCommentRemoved(
  input: { issueKey: string | null; commentId: string },
  deps: Deps,
): Promise<NoteOutcome> {
  const previous = await deps.findings.get(unseenId(input.commentId));
  const issueKey = input.issueKey ?? previous?.issueKey ?? null;
  if (issueKey === null) return 'not-found';
  return onComment({ issueKey, commentId: input.commentId }, deps);
}

/**
 * Trigger: the request's status or resolution changed. Notes posted shortly before a resolution
 * earn the "resolved within 10 minutes" signal, so they are scored again.
 */
export async function onResolved(issueKey: string, deps: Deps): Promise<number> {
  const snapshot = await deps.requests.load(issueKey, 'app');
  if (!snapshot) return 0;
  let rescored = 0;
  if (snapshot.done && snapshot.resolvedAt !== null) {
    const resolvedAt = Date.parse(snapshot.resolvedAt);
    for (const note of snapshot.comments) {
      const age = resolvedAt - Date.parse(note.created);
      if (note.isPublic || age < 0 || age > RESOLVE_WINDOW_MINUTES * 60_000) continue;
      await assessNote(snapshot, note.id, deps);
      rescored += 1;
    }
  }
  await refreshSilent(snapshot, deps);
  return rescored;
}
```

- [ ] **Step 4: Run the tests and the whole check**

Run: `npx vitest run apps/forge/test/services/notes.test.ts`
Expected: PASS (12 tests).

Run: `npm run check`
Expected: lint and build clean, 108 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/forge/src/services/notes.ts apps/forge/test/services/notes.test.ts
git commit -m "feat(forge): note triage from comment and resolution triggers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Language model confirmation and the daily sweep

**Files:**
- Create: `apps/forge/src/services/confirm.ts`, `apps/forge/src/services/daily.ts`
- Test: `apps/forge/test/services/confirm.test.ts`, `apps/forge/test/services/daily.test.ts`

**Interfaces:**
- Consumes: Task 5 (`applyDecision`, `assessNote`, `NoteOutcome`), Task 4 (`refreshSilent`, `noteRulesOnly`, `errorName`, `ConfirmJob`), Task 1 keys (`DAILY_SCAN_LIMIT`, `DAY_MS`, `RETENTION_DAYS`), engine `buildConfirmRequest`, `parseConfirmReply`, `decide`, `scoreNote`, `LlmOutcome`.
- Produces: `askModel(input, hash, deps) → LlmOutcome`, `confirmNote(job, deps) → NoteOutcome`, `dailySweep(deps) → {deleted, scanned, flagged}`.

Order inside `askModel`: cache first (a cached unusable reply counts as `invalid` without a call), then the switch, then the cap, then count the call before making it (a call that fails still counts against the cap), then cache whatever came back.

- [ ] **Step 1: Write the failing tests**

`apps/forge/test/services/confirm.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { contentHash } from '../../src/domain/hash';
import { confirmNote } from '../../src/services/confirm';
import { addRequest, comment, type Fakes, makeFakes } from '../fakes';

const BORDERLINE = 'Hi Maria, your laptop is ready.';
const job = { issueKey: 'HR-1', commentId: '102' };

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
  addRequest(f, { comments: [comment('102', BORDERLINE)] });
});

describe('confirmNote', () => {
  it('saves a finding when the model reads the note as written to the customer', async () => {
    f.llmReply.value = '{"verdict":"customer","quote":"your laptop is ready"}';
    expect(await confirmNote(job, f.deps)).toBe('finding');
    expect(f.findings.rows.get('u:102')).toMatchObject({
      mode: 'hybrid',
      evidence: 'your laptop is ready',
    });
    expect(f.usage.get('2026-12-10')).toBe(1);
  });

  it('drops the note when the model reads it as written to a colleague', async () => {
    f.llmReply.value = '{"verdict":"colleague","quote":"your laptop is ready"}';
    expect(await confirmNote(job, f.deps)).toBe('dropped');
  });

  it('asks the model once per note text: the second time comes from the cache', async () => {
    await confirmNote(job, f.deps);
    await confirmNote(job, f.deps);
    expect(f.llmCalls).toHaveLength(1);
    expect(f.cache.has(contentHash(BORDERLINE))).toBe(true);
  });

  it('stops calling the model at the daily cap and works on rules alone', async () => {
    f.settings.global = { llmEnabled: true, dailyCap: 1 };
    f.usage.set('2026-12-10', 1);
    expect(await confirmNote(job, f.deps)).toBe('dropped');
    expect(f.llmCalls).toHaveLength(0);
    expect(f.settings.health.lastRulesOnly?.why).toBe('cap');
  });

  it('survives a model error without a finding and logs no note text', async () => {
    f.llmReply.value = new Error('Hi Maria, your laptop is ready (echoed by a broken model)');
    expect(await confirmNote(job, f.deps)).toBe('dropped');
    expect(f.settings.health.lastRulesOnly?.why).toBe('error');
    expect(JSON.stringify(f.logs)).not.toContain('laptop');
  });

  it('caches an unusable reply so the same note is not retried every time', async () => {
    f.llmReply.value = 'I think it is for the customer';
    expect(await confirmNote(job, f.deps)).toBe('dropped');
    expect(f.settings.health.lastRulesOnly?.why).toBe('invalid');
    await confirmNote(job, f.deps);
    expect(f.llmCalls).toHaveLength(1);
  });

  it('re-reads the note: one made public while queued is not sent to the model', async () => {
    const raw = f.requests.get('HR-1');
    if (raw?.comments[0]) raw.comments[0].jsdPublic = true;
    expect(await confirmNote(job, f.deps)).toBe('public');
    expect(f.llmCalls).toHaveLength(0);
  });
});
```

`apps/forge/test/services/daily.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { dailySweep } from '../../src/services/daily';
import { refreshSilent } from '../../src/services/silent';
import { addRequest, COLLEAGUE, CUSTOMER, comment, type Fakes, makeFakes } from '../fakes';

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
});

/** The customer asked on Tuesday 1 December; the team wrote two internal notes since. */
const quietRequest = () =>
  addRequest(f, {
    comments: [
      comment('201', 'Any update on my laptop?', {
        author: CUSTOMER,
        isPublic: true,
        created: '2026-12-01T09:00:00.000+0000',
      }),
      comment('202', 'Waiting on the vendor.', {
        author: COLLEAGUE,
        created: '2026-12-02T09:00:00.000+0000',
      }),
      comment('203', 'Vendor says next week.', { created: '2026-12-03T09:00:00.000+0000' }),
    ],
  });

describe('dailySweep', () => {
  it('deletes findings past retention and re-checks open requests', async () => {
    quietRequest();
    f.openKeys = ['HR-1', 'HR-404'];
    const old = await f.deps.requests.load('HR-1', 'app');
    const row = old && (await refreshSilent(old, f.deps));
    if (!row) throw new Error('expected a silent finding');
    f.findings.rows.clear();
    await f.findings.save({ ...row, id: 'u:old', createdAt: '2026-05-01T00:00:00.000Z' });
    expect(await dailySweep(f.deps)).toEqual({ deleted: 1, scanned: 2, flagged: 1 });
  });

  it('keeps going when one request fails to load', async () => {
    quietRequest();
    const load = f.deps.requests.load;
    let calls = 0;
    f.deps.requests.load = async (key, identity) => {
      calls += 1;
      if (calls === 1) throw new Error('HTTP 500');
      return load(key, identity);
    };
    f.openKeys = ['HR-1', 'HR-1'];
    expect(await dailySweep(f.deps)).toMatchObject({ scanned: 2, flagged: 1 });
    expect(f.logs.some((l) => l.message === 'daily sweep skipped a request')).toBe(true);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/services/confirm.test.ts apps/forge/test/services/daily.test.ts`
Expected: FAIL, `Cannot find module '../../src/services/confirm'` and `Cannot find module '../../src/services/daily'`.

- [ ] **Step 3: Write the services**

`apps/forge/src/services/confirm.ts`:
```ts
import {
  buildConfirmRequest,
  decide,
  type LlmOutcome,
  type NoteInput,
  parseConfirmReply,
  scoreNote,
} from '@earshot/engine';
import { unseenId } from '../domain/finding';
import { contentHash } from '../domain/hash';
import { noteInputFor } from '../domain/jsm-map';
import type { ConfirmJob, Deps } from '../ports';
import { errorName } from './errors';
import { noteRulesOnly } from './findings';
import { applyDecision, assessNote, type NoteOutcome } from './notes';

/** Asks the language model about a borderline note, through the cache and the daily cap. */
export async function askModel(input: NoteInput, hash: string, deps: Deps): Promise<LlmOutcome> {
  const cached = await deps.cache.get(hash);
  if (cached !== undefined) {
    return cached ? { status: 'ok', answer: cached } : { status: 'unavailable', why: 'invalid' };
  }
  const global = await deps.settings.global();
  if (!global.llmEnabled) {
    await noteRulesOnly('off', deps);
    return { status: 'unavailable', why: 'off' };
  }
  const day = deps.clock.now().slice(0, 10);
  if ((await deps.usage.count(day)) >= global.dailyCap) {
    await noteRulesOnly('cap', deps);
    return { status: 'unavailable', why: 'cap' };
  }
  await deps.usage.increment(day);
  let reply: string;
  try {
    reply = await deps.llm.complete(buildConfirmRequest(input));
  } catch (error) {
    deps.log.warn('language model call failed', { error: errorName(error) });
    await noteRulesOnly('error', deps);
    return { status: 'unavailable', why: 'error' };
  }
  const answer = parseConfirmReply(reply, input.text);
  await deps.cache.set(hash, answer, deps.clock.now());
  if (!answer) {
    await noteRulesOnly('invalid', deps);
    return { status: 'unavailable', why: 'invalid' };
  }
  return { status: 'ok', answer };
}

/** Queue consumer: re-reads the note (it may have changed), then confirms it with the model. */
export async function confirmNote(job: ConfirmJob, deps: Deps): Promise<NoteOutcome> {
  const snapshot = await deps.requests.load(job.issueKey, 'app');
  if (!snapshot) return 'not-a-request';
  const note = snapshot.comments.find((c) => c.id === job.commentId);
  if (!note || note.isPublic || note.actor.side === 'customer') {
    return assessNote(snapshot, job.commentId, deps, 'skip');
  }
  const previous = await deps.findings.get(unseenId(note.id));
  const hash = contentHash(note.text);
  if (previous && previous.status !== 'open' && previous.contentHash === hash) return 'unchanged';
  const input = noteInputFor(snapshot, note);
  const rule = scoreNote(input);
  const outcome: LlmOutcome =
    rule.route === 'llm' ? await askModel(input, hash, deps) : { status: 'not-needed' };
  return applyDecision(snapshot, note, decide(rule, outcome), hash, previous, deps);
}
```

`apps/forge/src/services/daily.ts`:
```ts
import { DAILY_SCAN_LIMIT, DAY_MS, RETENTION_DAYS } from '../keys';
import type { Deps } from '../ports';
import { errorName } from './errors';
import { refreshSilent } from './silent';

/** Scheduled daily: deletes findings past retention and re-checks open requests for silence. */
export async function dailySweep(
  deps: Deps,
): Promise<{ deleted: number; scanned: number; flagged: number }> {
  const cutoff = new Date(Date.parse(deps.clock.now()) - RETENTION_DAYS * DAY_MS).toISOString();
  const deleted = await deps.findings.deleteOlderThan(cutoff);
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
  return { deleted, scanned: keys.length, flagged };
}
```

- [ ] **Step 4: Run the tests and the whole check**

Run: `npx vitest run apps/forge/test/services/confirm.test.ts apps/forge/test/services/daily.test.ts`
Expected: PASS (9 tests).

Run: `npm run check`
Expected: lint and build clean, 117 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/forge/src/services/confirm.ts apps/forge/src/services/daily.ts apps/forge/test/services/confirm.test.ts apps/forge/test/services/daily.test.ts
git commit -m "feat(forge): language model confirmation with cache and daily cap, and the daily sweep

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Panel, blind spots and admin services

**Files:**
- Create: `apps/forge/src/services/panel.ts`, `apps/forge/src/services/blindspots.ts`, `apps/forge/src/services/admin.ts`
- Test: `apps/forge/test/services/panel.test.ts`, `apps/forge/test/services/blindspots.test.ts`, `apps/forge/test/services/admin.test.ts`

**Interfaces:**
- Consumes: Tasks 2 to 5, engine `buildCustomerTimeline`, `CustomerTimeline`, `firstName`, `sanitizeForCustomer`, `Removal`, `Reason`, `AuthorKind`.
- Produces:
  - `REPLY_MAX = 32000`, `PanelContext {issueKey, accountId}`, `FindingView {id, kind, commentId, evidence, reasons, verdict, mode, authorKind, createdAt}`, `PanelState = {kind: 'not-a-request'} | {kind: 'ready', issueKey, reporterFirstName, unseen: FindingView[], silent: FindingView | null, timeline: CustomerTimeline}`.
  - `getPanel(ctx, deps) → PanelState`, `preview(ctx, findingId, deps) → {text, removed}`, `repost(ctx, findingId, text, deps) → {commentId, already}`, `dismiss(ctx, findingId, reason, deps)`.
  - `WINDOWS = [7, 30, 90]`, `WindowDays`, `windowOf(days)`, `BlindSpotRow {id, issueKey, summary, done, evidence, reasons, authorKind, mode, ageDays, since}`, `BlindSpots {days, unseen, silent}`, `listBlindSpots(projectKey, days, deps)`.
  - `AdminState {projects, global, health: {day, llmCalls, lastRulesOnly}}`, `getAdmin(deps)`, `getProjectSettings(key, deps)`, `saveProjectSettings(key, value, deps)`, `saveGlobalSettings(value, deps)`.

Every panel action re-reads the request as the viewer first (`requests.load(key, 'user')`), so a viewer who lost access gets `NOT_VISIBLE` and nothing is posted. A finding whose issue key is not the panel's issue is treated as not open.

- [ ] **Step 1: Write the failing tests**

`apps/forge/test/services/panel.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { UserError } from '../../src/services/errors';
import { onComment } from '../../src/services/notes';
import { dismiss, getPanel, preview, REPLY_MAX, repost } from '../../src/services/panel';
import { addRequest, COLLEAGUE, comment, type Fakes, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.\nInternal: ticket in https://example.atlassian.net/jira/servicedesk/projects/HR';
const ctx = { issueKey: 'HR-1', accountId: 'acc-agent' };

let f: Fakes;
beforeEach(async () => {
  f = makeFakes();
  addRequest(f, {
    comments: [
      comment('300', 'Looking into it.', {
        author: COLLEAGUE,
        created: '2026-12-09T08:00:00.000+0000',
      }),
      comment('301', NOTE),
    ],
  });
  await onComment({ issueKey: 'HR-1', commentId: '301' }, f.deps);
});

describe('getPanel', () => {
  it('shows open warnings, the customer timeline and the reporter first name', async () => {
    const state = await getPanel(ctx, f.deps);
    if (state.kind !== 'ready') throw new Error('expected a ready panel');
    expect(state.reporterFirstName).toBe('Maria');
    expect(state.unseen.map((u) => u.id)).toEqual(['u:301']);
    expect(state.timeline.entries.length).toBeGreaterThan(0);
  });

  it('shows nothing to a person who cannot see the request', async () => {
    f.hidden.add('HR-1');
    expect(await getPanel(ctx, f.deps)).toEqual({ kind: 'not-a-request' });
  });

  it('catches up on a note whose trigger never arrived', async () => {
    f.requests.get('HR-1')?.comments.push(comment('302', NOTE.replace('password', 'PIN')));
    const state = await getPanel(ctx, f.deps);
    if (state.kind !== 'ready') throw new Error('expected a ready panel');
    expect(state.unseen.map((u) => u.id).sort()).toEqual(['u:301', 'u:302']);
  });

  it('clears a warning whose note was made public while no trigger arrived', async () => {
    const raw = f.requests.get('HR-1');
    const note = raw?.comments.find((c) => c.id === '301');
    if (note) note.jsdPublic = true;
    const state = await getPanel(ctx, f.deps);
    if (state.kind !== 'ready') throw new Error('expected a ready panel');
    expect(state.unseen).toEqual([]);
  });
});

describe('preview', () => {
  it('drops team lines and internal links from the draft reply', async () => {
    const draft = await preview(ctx, 'u:301', f.deps);
    expect(draft.text).not.toContain('atlassian.net');
    expect(draft.removed.length).toBeGreaterThan(0);
  });

  it('refuses a finding from another request', async () => {
    await expect(preview({ ...ctx, issueKey: 'HR-1' }, 'u:999', f.deps)).rejects.toBeInstanceOf(
      UserError,
    );
  });
});

describe('repost', () => {
  it('posts once as the agent and marks the warning as resent', async () => {
    const result = await repost(ctx, 'u:301', '  Hi Maria, your password is reset.  ', f.deps);
    expect(result.already).toBe(false);
    expect(f.posted).toEqual([{ issueKey: 'HR-1', text: 'Hi Maria, your password is reset.' }]);
    expect(f.findings.rows.get('u:301')).toMatchObject({
      status: 'resent',
      actedBy: 'acc-agent',
      resentCommentId: result.commentId,
    });
  });

  it('does not post twice when the button is pressed again', async () => {
    const first = await repost(ctx, 'u:301', 'Hi Maria', f.deps);
    const second = await repost(ctx, 'u:301', 'Hi Maria', f.deps);
    expect(second).toEqual({ commentId: first.commentId, already: true });
    expect(f.posted).toHaveLength(1);
  });

  it('refuses an empty or oversized reply before posting anything', async () => {
    await expect(repost(ctx, 'u:301', '   ', f.deps)).rejects.toThrow('Write the reply');
    await expect(repost(ctx, 'u:301', 'x'.repeat(REPLY_MAX + 1), f.deps)).rejects.toThrow(
      'too long',
    );
    expect(f.posted).toEqual([]);
  });

  it('refuses a person who cannot see the request', async () => {
    f.hidden.add('HR-1');
    await expect(repost(ctx, 'u:301', 'Hi Maria', f.deps)).rejects.toThrow('cannot see');
    expect(f.posted).toEqual([]);
  });

  it('refuses a dismissed warning', async () => {
    await dismiss(ctx, 'u:301', 'to_colleague', f.deps);
    await expect(repost(ctx, 'u:301', 'Hi Maria', f.deps)).rejects.toThrow('no longer open');
  });
});

describe('dismiss', () => {
  it('needs one of the known reasons', async () => {
    await expect(dismiss(ctx, 'u:301', 'because', f.deps)).rejects.toThrow('Choose why');
  });

  it('records the reason and who dismissed it', async () => {
    await dismiss(ctx, 'u:301', 'quotes_customer', f.deps);
    expect(f.findings.rows.get('u:301')).toMatchObject({
      status: 'dismissed',
      dismissReason: 'quotes_customer',
      actedBy: 'acc-agent',
    });
    expect(f.properties.get('HR-1')?.unseen).toBe('false');
  });
});
```

`apps/forge/test/services/blindspots.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { listBlindSpots, windowOf } from '../../src/services/blindspots';
import { onComment } from '../../src/services/notes';
import { addRequest, comment, type Fakes, issue, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';

let f: Fakes;
beforeEach(async () => {
  f = makeFakes();
  addRequest(f, { issue: issue('HR-1'), comments: [comment('401', NOTE)] });
  addRequest(f, {
    issue: issue('HR-2', { status: { name: 'Resolved', statusCategory: { key: 'done' } } }),
    comments: [comment('402', NOTE)],
  });
  addRequest(f, { issue: issue('HR-3'), comments: [comment('403', NOTE)] });
  f.clock.now = '2026-12-09T10:00:00.000Z';
  await onComment({ issueKey: 'HR-1', commentId: '401' }, f.deps);
  f.clock.now = '2026-12-09T09:00:00.000Z';
  await onComment({ issueKey: 'HR-2', commentId: '402' }, f.deps);
  await onComment({ issueKey: 'HR-3', commentId: '403' }, f.deps);
  f.clock.now = '2026-12-10T12:00:00.000Z';
});

describe('listBlindSpots', () => {
  it('lists resolved requests first, then the newest', async () => {
    const result = await listBlindSpots('HR', 30, f.deps);
    expect(result.unseen.map((r) => r.issueKey)).toEqual(['HR-2', 'HR-1', 'HR-3']);
    expect(result.unseen[0]).toMatchObject({
      done: true,
      ageDays: 1,
      summary: 'Laptop will not start',
    });
  });

  it('lists only requests the calling user can see', async () => {
    f.hidden.add('HR-3');
    const result = await listBlindSpots('HR', 30, f.deps);
    expect(result.unseen.map((r) => r.issueKey)).not.toContain('HR-3');
  });

  it('accepts only the 7, 30 and 90 day windows', () => {
    expect(windowOf(7)).toBe(7);
    expect(windowOf(90)).toBe(90);
    expect(windowOf(365)).toBe(30);
    expect(windowOf('7')).toBe(30);
  });

  it('leaves out findings older than the window', async () => {
    f.clock.now = '2026-12-20T12:00:00.000Z';
    expect((await listBlindSpots('HR', 7, f.deps)).unseen).toEqual([]);
  });
});
```

`apps/forge/test/services/admin.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT_SETTINGS } from '../../src/domain/settings';
import {
  getAdmin,
  getProjectSettings,
  saveGlobalSettings,
  saveProjectSettings,
} from '../../src/services/admin';
import { makeFakes } from '../fakes';

describe('admin', () => {
  it("shows projects, settings and today's language model use", async () => {
    const f = makeFakes();
    f.usage.set('2026-12-10', 12);
    expect(await getAdmin(f.deps)).toEqual({
      projects: [{ key: 'HR', name: 'Human Resources' }],
      global: { llmEnabled: true, dailyCap: 200 },
      health: { day: '2026-12-10', llmCalls: 12, lastRulesOnly: null },
    });
  });

  it('saves valid project settings and refuses out-of-range ones', async () => {
    const f = makeFakes();
    const settings = {
      ...DEFAULT_PROJECT_SETTINGS,
      silent: { minWorkingDays: 5, minInternalEvents: 3 },
    };
    await saveProjectSettings('HR', settings, f.deps);
    expect(await getProjectSettings('HR', f.deps)).toEqual(settings);
    await expect(
      saveProjectSettings(
        'HR',
        { ...settings, silent: { minWorkingDays: 0, minInternalEvents: 3 } },
        f.deps,
      ),
    ).rejects.toThrow('Working days');
  });

  it('refuses a malformed project key', async () => {
    const f = makeFakes();
    await expect(getProjectSettings('hr; drop', f.deps)).rejects.toThrow('service project');
  });

  it('caps the daily language model calls at 5000', async () => {
    const f = makeFakes();
    await expect(saveGlobalSettings({ llmEnabled: true, dailyCap: 5001 }, f.deps)).rejects.toThrow(
      '0 to 5000',
    );
    expect(await saveGlobalSettings({ llmEnabled: false, dailyCap: 0 }, f.deps)).toEqual({
      llmEnabled: false,
      dailyCap: 0,
    });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/services/panel.test.ts apps/forge/test/services/blindspots.test.ts apps/forge/test/services/admin.test.ts`
Expected: FAIL, `Cannot find module` for `../../src/services/panel`, `blindspots` and `admin`.

- [ ] **Step 3: Write the services**

`apps/forge/src/services/panel.ts`:
```ts
import {
  type AuthorKind,
  buildCustomerTimeline,
  type CustomerTimeline,
  firstName,
  type Reason,
  type Removal,
  sanitizeForCustomer,
} from '@earshot/engine';
import {
  DISMISS_REASONS,
  type DismissReason,
  type FindingRow,
  unseenId,
  withStatus,
} from '../domain/finding';
import type { RequestSnapshot } from '../domain/jsm-map';
import { DAY_MS, RECONCILE_DAYS } from '../keys';
import type { Deps } from '../ports';
import { NOT_OPEN, NOT_VISIBLE, UserError } from './errors';
import { saveAndSync } from './findings';
import { assessNote } from './notes';
import { refreshSilent } from './silent';

export const REPLY_MAX = 32_000;

export interface PanelContext {
  issueKey: string;
  accountId: string;
}

export interface FindingView {
  id: string;
  kind: FindingRow['kind'];
  commentId: string | null;
  evidence: string;
  reasons: Reason[];
  verdict: FindingRow['verdict'];
  mode: FindingRow['mode'];
  authorKind: AuthorKind | null;
  createdAt: string;
}

export type PanelState =
  | { kind: 'not-a-request' }
  | {
      kind: 'ready';
      issueKey: string;
      reporterFirstName: string;
      unseen: FindingView[];
      silent: FindingView | null;
      timeline: CustomerTimeline;
    };

const view = (row: FindingRow): FindingView => ({
  id: row.id,
  kind: row.kind,
  commentId: row.commentId,
  evidence: row.evidence,
  reasons: row.reasons,
  verdict: row.verdict,
  mode: row.mode,
  authorKind: row.authorKind,
  createdAt: row.createdAt,
});

/** Jira is the source of truth: catch up on anything a late or missed trigger left behind. */
async function reconcile(snapshot: RequestSnapshot, deps: Deps): Promise<void> {
  const since = Date.parse(deps.clock.now()) - RECONCILE_DAYS * DAY_MS;
  const rows = new Map((await deps.findings.forIssue(snapshot.issueKey)).map((r) => [r.id, r]));
  const commentIds = new Set(snapshot.comments.map((c) => c.id));
  for (const note of snapshot.comments) {
    const row = rows.get(unseenId(note.id));
    const fresh =
      !row && !note.isPublic && note.actor.side === 'support' && Date.parse(note.created) >= since;
    if (fresh || (row?.status === 'open' && note.isPublic)) {
      await assessNote(snapshot, note.id, deps, 'skip');
    }
  }
  for (const row of rows.values()) {
    if (row.kind === 'unseen_reply' && row.status === 'open' && row.commentId) {
      if (!commentIds.has(row.commentId)) await assessNote(snapshot, row.commentId, deps, 'skip');
    }
  }
  await refreshSilent(snapshot, deps);
}

async function visibleSnapshot(issueKey: string, deps: Deps): Promise<RequestSnapshot> {
  const snapshot = await deps.requests.load(issueKey, 'user');
  if (!snapshot) throw new UserError(NOT_VISIBLE);
  return snapshot;
}

async function openFinding(
  snapshot: RequestSnapshot,
  findingId: string,
  deps: Deps,
): Promise<FindingRow> {
  const row = await deps.findings.get(findingId);
  if (!row || row.issueKey !== snapshot.issueKey) throw new UserError(NOT_OPEN);
  return row;
}

export async function getPanel(ctx: PanelContext, deps: Deps): Promise<PanelState> {
  const snapshot = await deps.requests.load(ctx.issueKey, 'user');
  if (!snapshot) return { kind: 'not-a-request' };
  await reconcile(snapshot, deps);
  const settings = await deps.settings.project(snapshot.projectKey);
  const open = (await deps.findings.forIssue(snapshot.issueKey)).filter((r) => r.status === 'open');
  const silent = open.find((r) => r.kind === 'silent_outside');
  return {
    kind: 'ready',
    issueKey: snapshot.issueKey,
    reporterFirstName: firstName(snapshot.people.reporter.displayName) || 'The customer',
    unseen: open
      .filter((r) => r.kind === 'unseen_reply')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(view),
    silent: silent ? view(silent) : null,
    timeline: buildCustomerTimeline(snapshot.events, snapshot.people, settings.notifications),
  };
}

/** The note as a reply: colleague mentions, internal links and team-only lines removed. */
export async function preview(
  ctx: PanelContext,
  findingId: string,
  deps: Deps,
): Promise<{ text: string; removed: Removal[] }> {
  const snapshot = await visibleSnapshot(ctx.issueKey, deps);
  const row = await openFinding(snapshot, findingId, deps);
  const note = snapshot.comments.find((c) => c.id === row.commentId);
  if (row.kind !== 'unseen_reply' || row.status !== 'open' || !note) throw new UserError(NOT_OPEN);
  return sanitizeForCustomer(note.text, snapshot.supportNames);
}

/** Posts the reply as the agent; the original note is kept and the finding becomes resent. */
export async function repost(
  ctx: PanelContext,
  findingId: string,
  text: string,
  deps: Deps,
): Promise<{ commentId: string; already: boolean }> {
  const body = text.trim();
  if (body === '') throw new UserError('Write the reply before posting it.');
  if (body.length > REPLY_MAX) throw new UserError('The reply is too long for one comment.');
  const snapshot = await visibleSnapshot(ctx.issueKey, deps);
  const row = await openFinding(snapshot, findingId, deps);
  if (row.kind !== 'unseen_reply') throw new UserError(NOT_OPEN);
  if (row.status === 'resent') return { commentId: row.resentCommentId ?? '', already: true };
  if (row.status !== 'open') throw new UserError(NOT_OPEN);
  const commentId = await deps.poster.postPublic(snapshot.issueKey, body);
  await saveAndSync(
    withStatus(
      row,
      { status: 'resent', actedBy: ctx.accountId, resentCommentId: commentId },
      deps.clock.now(),
    ),
    snapshot.issueId,
    deps,
  );
  return { commentId, already: false };
}

/** "Not for the customer" (or "Not silent"): needs a reason, kept for the team lead and tuning. */
export async function dismiss(
  ctx: PanelContext,
  findingId: string,
  reason: string,
  deps: Deps,
): Promise<void> {
  if (!(DISMISS_REASONS as readonly string[]).includes(reason)) {
    throw new UserError('Choose why this is not for the customer.');
  }
  const snapshot = await visibleSnapshot(ctx.issueKey, deps);
  const row = await openFinding(snapshot, findingId, deps);
  if (row.status !== 'open') throw new UserError(NOT_OPEN);
  await saveAndSync(
    withStatus(
      row,
      { status: 'dismissed', dismissReason: reason as DismissReason, actedBy: ctx.accountId },
      deps.clock.now(),
    ),
    snapshot.issueId,
    deps,
  );
}
```

`apps/forge/src/services/blindspots.ts`:
```ts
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
  return {
    days: window,
    // Resolved requests first: the customer may believe the request was closed without an answer.
    unseen: listed
      .filter(isUnseen)
      .sort((a, b) => Number(b.done) - Number(a.done) || b.since.localeCompare(a.since)),
    silent: listed.filter((r) => !isUnseen(r)).sort((a, b) => a.since.localeCompare(b.since)),
  };
}
```

`apps/forge/src/services/admin.ts`:
```ts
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
```

- [ ] **Step 4: Run the tests and the whole check**

Run: `npx vitest run apps/forge/test/services/panel.test.ts apps/forge/test/services/blindspots.test.ts apps/forge/test/services/admin.test.ts`
Expected: PASS (21 tests).

Run: `npm run check`
Expected: lint and build clean, 138 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/forge/src/services/panel.ts apps/forge/src/services/blindspots.ts apps/forge/src/services/admin.ts apps/forge/test/services/panel.test.ts apps/forge/test/services/blindspots.test.ts apps/forge/test/services/admin.test.ts
git commit -m "feat(forge): panel, blind spots and admin services

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Forge adapters

**Files:**
- Create: `apps/forge/src/infra/sql.ts`, `apps/forge/src/infra/forge-sql.ts`, `apps/forge/src/infra/kvs.ts`, `apps/forge/src/infra/jira.ts`, `apps/forge/src/infra/jira-ports.ts`, `apps/forge/src/infra/llm.ts`, `apps/forge/src/infra/platform.ts`, `apps/forge/src/infra/deps.ts`
- Test: `apps/forge/test/infra/sql.test.ts`, `apps/forge/test/infra/kvs-llm.test.ts`, `apps/forge/test/infra/jira-ports.test.ts`, `apps/forge/test/infra/platform.test.ts`

**Interfaces:**
- Consumes: every port in `src/ports.ts` (Task 4), `mapSnapshot` and REST shapes (Task 3), settings readers (Task 2), keys (Task 1).
- Produces:
  - `SqlRunner {rows(statement, params?), run(statement, params?) → affected rows}`, `MIGRATIONS` (`v001_create_finding` … `v005_create_usage_day`), `toParams(row)`, `fromRow(record)`, `SqlFindingStore`, `SqlCache`, `SqlUsage` (each `new X(runner, ready)`).
  - `forgeSql: SqlRunner`, `ensureSchema()` (runs the migrations once per function instance; retried after a failure).
  - `KeyValue {get, set}`, `forgeKeyValue`, `KvsSettings`.
  - `Reply {status, body}`, `JiraClient {request(route, {method?, body?})}`, `JiraAs = (identity) => JiraClient`, `JiraError`, `forgeJiraAs`, `ok(reply)`.
  - `ForgeRequests(jiraAs, findings)`, `ForgePoster(jiraAs)`, `ForgeSearch(jiraAs)`, `ForgeProperty(jiraAs, log)`, `ForgeProjects(jiraAs)`.
  - `FALLBACK_MODEL`, `haikuVersion(name)`, `chooseModel(models)`, `ForgeLlm`.
  - `consoleLog`, `ForgeQueue`, `ForgeRealtime(log)`.
  - `forgeDeps() → Deps`.

REST calls, with the identity each one uses:

| Port | Call | As |
|---|---|---|
| `requests.load` | `GET /rest/api/3/issue/{key}?fields=*all&expand=names`, `GET /rest/servicedeskapi/request/{key}/status` (404 means not a service request), `GET /rest/api/3/issue/{key}/changelog`, `GET /rest/api/3/issue/{key}/comment?orderBy=created`; each paged, at most 5 pages | caller's choice |
| `poster.postPublic` | `POST /rest/servicedeskapi/request/{key}/comment` `{body, public: true}` | user |
| `search.visible` | `POST /rest/api/3/issue/bulkfetch` (100 keys a call) | user |
| `search.openRequests` | `POST /rest/api/3/search/jql` `"Request Type" is not EMPTY AND statusCategory != Done ORDER BY updated DESC` | app |
| `property.set` | `PUT /rest/api/3/issue/{key}/properties/earshot` (a failure is logged, not thrown) | app |
| `projects.serviceProjects` | `GET /rest/servicedeskapi/servicedesk?limit=100` | user |

The Forge packages need the Forge runtime when they load (`Forge runtime not found`), so tests that import an adapter which imports `@forge/kvs`, `@forge/llm`, `@forge/sql`, `@forge/events` or `@forge/realtime` replace those modules with `vi.mock`. `@forge/api`'s `route` works outside Forge and is used as it is.

- [ ] **Step 1: Write the failing tests**

`apps/forge/test/infra/sql.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import type { FindingRow } from '../../src/domain/finding';
import {
  fromRow,
  MIGRATIONS,
  SqlCache,
  SqlFindingStore,
  type SqlRunner,
  SqlUsage,
  toParams,
} from '../../src/infra/sql';

const ROW: FindingRow = {
  id: 'u:1',
  issueKey: 'HR-1',
  projectKey: 'HR',
  kind: 'unseen_reply',
  commentId: '1',
  score: 70,
  verdict: 'likely',
  mode: 'hybrid',
  reasons: [{ code: 'greeting-customer', points: 30, text: 'Greets Maria' }],
  evidence: 'Hi Maria',
  authorKind: 'human',
  status: 'open',
  dismissReason: null,
  clearReason: null,
  actedBy: null,
  actedAt: null,
  resentCommentId: null,
  contentHash: 'abc',
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

const COLUMNS = [
  'id',
  'issue_key',
  'project_key',
  'kind',
  'comment_id',
  'score',
  'verdict',
  'mode',
  'reasons',
  'evidence_quote',
  'author_kind',
  'status',
  'dismiss_reason',
  'clear_reason',
  'acted_by',
  'acted_at',
  'resent_comment_id',
  'content_hash',
  'created_at',
  'updated_at',
];

/** Records statements and answers selects from a queue of canned rows. */
function recorder(answers: Record<string, unknown>[][] = []) {
  const calls: { statement: string; params: unknown[] }[] = [];
  const runner: SqlRunner = {
    rows: async (statement, params = []) => {
      calls.push({ statement, params });
      return answers.shift() ?? [];
    },
    run: async (statement, params = []) => {
      calls.push({ statement, params });
      return 3;
    },
  };
  return { calls, runner, ready: async () => undefined };
}

describe('migrations', () => {
  it('are append-only, uniquely named and avoid the reserved word usage', () => {
    const names = MIGRATIONS.map(([name]) => name);
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toBe('v001_create_finding');
    expect(MIGRATIONS.some(([, sql]) => /\busage\s*\(/i.test(sql))).toBe(false);
  });
});

describe('SqlFindingStore', () => {
  it('round-trips a row through the column order', () => {
    const asRow = Object.fromEntries(COLUMNS.map((c, i) => [c, toParams(ROW)[i]]));
    expect(fromRow(asRow)).toEqual(ROW);
  });

  it('reads broken reasons as an empty list instead of failing', () => {
    const asRow = Object.fromEntries(COLUMNS.map((c, i) => [c, toParams(ROW)[i]]));
    expect(fromRow({ ...asRow, reasons: 'not json' }).reasons).toEqual([]);
  });

  it('upserts with bound parameters only', async () => {
    const { calls, runner, ready } = recorder();
    await new SqlFindingStore(runner, ready).save({
      ...ROW,
      evidence: "Maria's laptop'); DROP TABLE finding; --",
    });
    expect(calls[0]?.statement).toMatch(/^INSERT INTO finding .* ON DUPLICATE KEY UPDATE/);
    expect(calls[0]?.statement).not.toContain('DROP');
    expect(calls[0]?.params).toHaveLength(20);
  });

  it('queries open findings of a project with the window bound as a parameter', async () => {
    const { calls, runner, ready } = recorder([[]]);
    await new SqlFindingStore(runner, ready).openInProject('HR', '2026-11-10T00:00:00.000Z');
    expect(calls[0]?.params).toEqual(['HR', '2026-11-10T00:00:00.000Z']);
    expect(calls[0]?.statement).toContain("status = 'open'");
  });

  it('runs the schema check before every query', async () => {
    const { runner } = recorder([[]]);
    let checks = 0;
    const store = new SqlFindingStore(runner, async () => {
      checks += 1;
    });
    await store.get('u:1');
    await store.deleteOlderThan('2026-01-01');
    expect(checks).toBe(2);
  });
});

describe('SqlCache and SqlUsage', () => {
  it('tells "not cached" apart from "cached as unusable"', async () => {
    const { runner, ready } = recorder([
      [],
      [{ result: null }],
      [{ result: '{"verdict":"customer","quote":"Hi"}' }],
    ]);
    const cache = new SqlCache(runner, ready);
    expect(await cache.get('h')).toBeUndefined();
    expect(await cache.get('h')).toBeNull();
    expect(await cache.get('h')).toEqual({ verdict: 'customer', quote: 'Hi' });
  });

  it('counts calls per day, starting at zero', async () => {
    const { calls, runner, ready } = recorder([[], [{ llm_calls: 4 }]]);
    const usage = new SqlUsage(runner, ready);
    expect(await usage.count('2026-12-10')).toBe(0);
    expect(await usage.count('2026-12-10')).toBe(4);
    await usage.increment('2026-12-10');
    expect(calls[2]?.statement).toContain('llm_calls = llm_calls + 1');
  });
});
```

`apps/forge/test/infra/kvs-llm.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROJECT_SETTINGS } from '../../src/domain/settings';
import { type KeyValue, KvsSettings } from '../../src/infra/kvs';
import { chooseModel, FALLBACK_MODEL, ForgeLlm } from '../../src/infra/llm';

// The Forge packages need the Forge runtime when they load; tests replace them.
const llm = vi.hoisted(() => ({ chat: vi.fn(), list: vi.fn() }));
vi.mock('@forge/kvs', () => ({ kvs: {} }));
vi.mock('@forge/llm', () => llm);

const memory = (): KeyValue & { data: Map<string, unknown> } => {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => {
      data.set(key, value);
    },
  };
};

describe('KvsSettings', () => {
  it('stores settings per project under their own key', async () => {
    const store = memory();
    const settings = new KvsSettings(store);
    const custom = {
      ...DEFAULT_PROJECT_SETTINGS,
      silent: { minWorkingDays: 4, minInternalEvents: 2 },
    };
    await settings.saveProject('HR', custom);
    expect(store.data.has('settings:project:HR')).toBe(true);
    expect(await settings.project('HR')).toEqual(custom);
    expect(await settings.project('IT')).toEqual(DEFAULT_PROJECT_SETTINGS);
  });

  it('reads a corrupted stored value as the defaults', async () => {
    const store = memory();
    store.data.set('settings:global', { llmEnabled: 'yes' });
    expect(await new KvsSettings(store).global()).toEqual({ llmEnabled: true, dailyCap: 200 });
  });
});

describe('chooseModel', () => {
  it('picks the newest active Haiku, comparing versions as numbers', () => {
    expect(
      chooseModel([
        { model: 'claude-haiku-4-5-20251001', status: 'ACTIVE' },
        { model: 'claude-haiku-10', status: 'active' },
        { model: 'claude-haiku-12', status: 'deprecated' },
        { model: 'claude-sonnet-5-5', status: 'active' },
      ]),
    ).toBe('claude-haiku-10');
  });

  it('falls back when no Haiku is active', () => {
    expect(chooseModel([{ model: 'claude-opus-5-5', status: 'active' }])).toBe(FALLBACK_MODEL);
  });
});

describe('ForgeLlm', () => {
  it('asks the chosen model once per hour for the list and joins text parts', async () => {
    llm.list.mockResolvedValue({ models: [{ model: 'claude-haiku-5-5', status: 'active' }] });
    llm.chat.mockResolvedValue({
      choices: [
        {
          message: {
            content: [
              { type: 'text', text: '{"verdict":' },
              { type: 'text', text: '"customer"}' },
            ],
          },
        },
      ],
    });
    const client = new ForgeLlm();
    const request = { system: 's', user: 'u', maxOutputTokens: 120 };
    expect(await client.complete(request)).toBe('{"verdict":"customer"}');
    await client.complete(request);
    expect(llm.list).toHaveBeenCalledTimes(1);
    expect(llm.chat).toHaveBeenCalledWith({
      model: 'claude-haiku-5-5',
      messages: [
        { role: 'system', content: 's' },
        { role: 'user', content: 'u' },
      ],
      max_completion_tokens: 120,
    });
  });
});
```

`apps/forge/test/infra/jira-ports.test.ts`:
```ts
import type { Route } from '@forge/api';
import { describe, expect, it } from 'vitest';
import type { JiraAs, Reply } from '../../src/infra/jira';
import { ForgePoster, ForgeProperty, ForgeRequests, ForgeSearch } from '../../src/infra/jira-ports';
import type { Identity } from '../../src/ports';
import { comment, issue, makeFakes } from '../fakes';

type Handler = (path: string, init: { method?: string; body?: unknown }) => Reply;

function fakeJira(handler: Handler) {
  const calls: { identity: Identity; path: string; method: string; body?: unknown }[] = [];
  const jiraAs: JiraAs = (identity) => ({
    request: async (path: Route, init = {}) => {
      calls.push({ identity, path: path.value, method: init.method ?? 'GET', body: init.body });
      return handler(path.value, init);
    },
  });
  return { calls, jiraAs };
}

const okReply = (body: unknown): Reply => ({ status: 200, body });

describe('ForgeRequests', () => {
  const routes: Handler = (path) => {
    if (path.startsWith('/rest/api/3/issue/HR-1?')) return okReply(issue('HR-1'));
    if (path.startsWith('/rest/servicedeskapi/request/HR-1/status'))
      return okReply({ values: [], isLastPage: true });
    if (path.startsWith('/rest/api/3/issue/HR-1/changelog'))
      return okReply({ values: [], isLast: true });
    if (path.startsWith('/rest/api/3/issue/HR-1/comment'))
      return okReply({ comments: [comment('1', 'Hi Maria')], total: 1 });
    return { status: 404, body: null };
  };

  it('reads the issue, status history, changelog and comments as the given identity', async () => {
    const { calls, jiraAs } = fakeJira(routes);
    const snapshot = await new ForgeRequests(jiraAs, makeFakes().findings).load('HR-1', 'user');
    expect(snapshot?.comments.map((c) => c.text)).toEqual(['Hi Maria']);
    expect(new Set(calls.map((c) => c.identity))).toEqual(new Set(['user']));
  });

  it('treats an issue servicedeskapi does not know as not a service request', async () => {
    const { jiraAs } = fakeJira((path) =>
      path.startsWith('/rest/api/3/issue/DEV-1?')
        ? okReply(issue('DEV-1'))
        : { status: 404, body: null },
    );
    expect(await new ForgeRequests(jiraAs, makeFakes().findings).load('DEV-1', 'app')).toBeNull();
  });

  it('refuses a malformed key without calling Jira', async () => {
    const { calls, jiraAs } = fakeJira(routes);
    expect(
      await new ForgeRequests(jiraAs, makeFakes().findings).load('../admin', 'app'),
    ).toBeNull();
    expect(calls).toEqual([]);
  });

  it('pages through long comment lists and stops at five pages', async () => {
    let page = 0;
    const { calls, jiraAs } = fakeJira((path) => {
      if (path.startsWith('/rest/api/3/issue/HR-1/comment')) {
        page += 1;
        return okReply({ comments: [comment(String(page), `note ${page}`)], total: 999 });
      }
      return routes(path, {});
    });
    const snapshot = await new ForgeRequests(jiraAs, makeFakes().findings).load('HR-1', 'app');
    expect(snapshot?.comments).toHaveLength(5);
    expect(calls.filter((c) => c.path.includes('/comment')).map((c) => c.path)[1]).toContain(
      'startAt=1',
    );
  });
});

describe('ForgePoster', () => {
  it('posts a public reply through servicedeskapi as the user', async () => {
    const { calls, jiraAs } = fakeJira(() => okReply({ id: 4242 }));
    expect(await new ForgePoster(jiraAs).postPublic('HR-1', 'Hi Maria')).toBe('4242');
    expect(calls[0]).toEqual({
      identity: 'user',
      path: '/rest/servicedeskapi/request/HR-1/comment',
      method: 'POST',
      body: { body: 'Hi Maria', public: true },
    });
  });

  it('fails loudly when Jira refuses, so the finding stays open', async () => {
    const { jiraAs } = fakeJira(() => ({ status: 403, body: null }));
    await expect(new ForgePoster(jiraAs).postPublic('HR-1', 'Hi')).rejects.toThrow('HTTP 403');
  });
});

describe('ForgeSearch', () => {
  it('checks visibility as the user with a bulk fetch', async () => {
    const { calls, jiraAs } = fakeJira(() =>
      okReply({
        issues: [
          {
            key: 'HR-1',
            fields: { summary: 'Laptop', status: { statusCategory: { key: 'done' } } },
          },
        ],
      }),
    );
    const visible = await new ForgeSearch(jiraAs).visible(['HR-1', 'HR-2', 'bad key']);
    expect([...visible.values()]).toEqual([{ key: 'HR-1', summary: 'Laptop', done: true }]);
    expect(calls[0]).toMatchObject({
      identity: 'user',
      body: { issueIdsOrKeys: ['HR-1', 'HR-2'] },
    });
  });

  it('pages open requests with the next page token, up to the limit', async () => {
    let n = 0;
    const { calls, jiraAs } = fakeJira(() => {
      n += 1;
      return okReply({
        issues: [{ key: `HR-${n}` }, { key: `HR-${n + 100}` }],
        nextPageToken: `t${n}`,
      });
    });
    expect(await new ForgeSearch(jiraAs).openRequests(3)).toEqual(['HR-1', 'HR-101', 'HR-2']);
    expect(calls[1]?.body).toMatchObject({ nextPageToken: 't1' });
  });
});

describe('ForgeProperty', () => {
  it('logs a failed property write instead of throwing', async () => {
    const f = makeFakes();
    const { jiraAs } = fakeJira(() => ({ status: 500, body: null }));
    await new ForgeProperty(jiraAs, f.deps.log).set('HR-1', {
      unseen: 'true',
      silentOutside: 'false',
      openFindings: 1,
    });
    expect(f.logs).toEqual([
      {
        level: 'warn',
        message: 'issue property write failed',
        data: { issueKey: 'HR-1', status: 500 },
      },
    ]);
  });
});
```

`apps/forge/test/infra/platform.test.ts`:
```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgeQueue, ForgeRealtime } from '../../src/infra/platform';
import { makeFakes } from '../fakes';

const forge = vi.hoisted(() => ({
  push: vi.fn(),
  publishGlobal: vi.fn(),
  enqueue: vi.fn(),
  run: vi.fn(),
}));
vi.mock('@forge/events', () => ({
  Queue: class {
    push = forge.push;
  },
}));
vi.mock('@forge/realtime', () => ({ publishGlobal: forge.publishGlobal }));
vi.mock('@forge/sql', () => ({
  sql: {},
  migrationRunner: { enqueue: forge.enqueue, run: forge.run },
}));

beforeEach(() => {
  vi.resetModules();
  for (const fn of Object.values(forge)) fn.mockReset();
});

describe('ForgeQueue', () => {
  it('runs one confirm job at a time per request', async () => {
    await new ForgeQueue().pushConfirm({ issueKey: 'HR-1', commentId: '7' });
    expect(forge.push).toHaveBeenCalledWith({
      body: { issueKey: 'HR-1', commentId: '7' },
      concurrency: { key: 'HR-1', limit: 1 },
    });
  });
});

describe('ForgeRealtime', () => {
  it('publishes IDs only and swallows a failed publish', async () => {
    const f = makeFakes();
    forge.publishGlobal.mockRejectedValueOnce(new Error('down'));
    await new ForgeRealtime(f.deps.log).publish({ issueId: '1', findingId: 'u:2' });
    expect(forge.publishGlobal).toHaveBeenCalledWith('earshot-findings', {
      issueId: '1',
      findingId: 'u:2',
    });
    expect(f.logs).toEqual([
      { level: 'warn', message: 'realtime publish failed', data: { error: 'Error' } },
    ]);
  });
});

describe('ensureSchema', () => {
  it('runs migrations once, and again after a failure', async () => {
    const { ensureSchema } = await import('../../src/infra/forge-sql');
    forge.run.mockRejectedValueOnce(new Error('busy')).mockResolvedValue([]);
    await expect(ensureSchema()).rejects.toThrow('busy');
    await ensureSchema();
    await ensureSchema();
    expect(forge.run).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/infra`
Expected: FAIL, `Cannot find module` for the `src/infra` modules.

- [ ] **Step 3: Write the adapters**

`apps/forge/src/infra/sql.ts`:
```ts
import type { LlmAnswer } from '@earshot/engine';
import { RULES_VERSION } from '@earshot/engine';
import type { FindingRow } from '../domain/finding';
import type { CachePort, FindingStore, UsagePort } from '../ports';

export interface SqlRunner {
  rows(statement: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
  /** Returns the number of affected rows. */
  run(statement: string, params?: unknown[]): Promise<number>;
}

/** Append only: never edit a migration that has been deployed. Times are ISO text. */
export const MIGRATIONS: readonly (readonly [string, string])[] = [
  [
    'v001_create_finding',
    `CREATE TABLE IF NOT EXISTS finding (
      id VARCHAR(80) NOT NULL PRIMARY KEY,
      issue_key VARCHAR(40) NOT NULL,
      project_key VARCHAR(20) NOT NULL,
      kind VARCHAR(20) NOT NULL,
      comment_id VARCHAR(40) NULL,
      score INT NOT NULL,
      verdict VARCHAR(10) NULL,
      mode VARCHAR(12) NOT NULL,
      reasons TEXT NOT NULL,
      evidence_quote TEXT NOT NULL,
      author_kind VARCHAR(12) NULL,
      status VARCHAR(12) NOT NULL,
      dismiss_reason VARCHAR(20) NULL,
      clear_reason VARCHAR(20) NULL,
      acted_by VARCHAR(128) NULL,
      acted_at VARCHAR(30) NULL,
      resent_comment_id VARCHAR(40) NULL,
      content_hash VARCHAR(64) NULL,
      created_at VARCHAR(30) NOT NULL,
      updated_at VARCHAR(30) NOT NULL
    )`,
  ],
  ['v002_index_finding_issue', 'CREATE INDEX idx_finding_issue ON finding (issue_key)'],
  [
    'v003_index_finding_project',
    'CREATE INDEX idx_finding_project ON finding (project_key, status, created_at)',
  ],
  [
    'v004_create_llm_cache',
    `CREATE TABLE IF NOT EXISTS llm_cache (
      content_hash VARCHAR(64) NOT NULL PRIMARY KEY,
      rules_version VARCHAR(20) NOT NULL,
      result TEXT NULL,
      created_at VARCHAR(30) NOT NULL
    )`,
  ],
  [
    'v005_create_usage_day',
    `CREATE TABLE IF NOT EXISTS usage_day (
      day VARCHAR(10) NOT NULL PRIMARY KEY,
      llm_calls INT NOT NULL
    )`,
  ],
];

const COLUMNS = [
  'id',
  'issue_key',
  'project_key',
  'kind',
  'comment_id',
  'score',
  'verdict',
  'mode',
  'reasons',
  'evidence_quote',
  'author_kind',
  'status',
  'dismiss_reason',
  'clear_reason',
  'acted_by',
  'acted_at',
  'resent_comment_id',
  'content_hash',
  'created_at',
  'updated_at',
] as const;

const SELECT = `SELECT ${COLUMNS.join(', ')} FROM finding`;

export function toParams(row: FindingRow): unknown[] {
  return [
    row.id,
    row.issueKey,
    row.projectKey,
    row.kind,
    row.commentId,
    row.score,
    row.verdict,
    row.mode,
    JSON.stringify(row.reasons),
    row.evidence,
    row.authorKind,
    row.status,
    row.dismissReason,
    row.clearReason,
    row.actedBy,
    row.actedAt,
    row.resentCommentId,
    row.contentHash,
    row.createdAt,
    row.updatedAt,
  ];
}

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));

function reasonsOf(value: unknown): FindingRow['reasons'] {
  try {
    const parsed: unknown = JSON.parse(String(value));
    return Array.isArray(parsed) ? (parsed as FindingRow['reasons']) : [];
  } catch {
    return [];
  }
}

export function fromRow(row: Record<string, unknown>): FindingRow {
  return {
    id: String(row.id),
    issueKey: String(row.issue_key),
    projectKey: String(row.project_key),
    kind: row.kind as FindingRow['kind'],
    commentId: text(row.comment_id),
    score: Number(row.score),
    verdict: text(row.verdict) as FindingRow['verdict'],
    mode: row.mode as FindingRow['mode'],
    reasons: reasonsOf(row.reasons),
    evidence: String(row.evidence_quote ?? ''),
    authorKind: text(row.author_kind) as FindingRow['authorKind'],
    status: row.status as FindingRow['status'],
    dismissReason: text(row.dismiss_reason) as FindingRow['dismissReason'],
    clearReason: text(row.clear_reason) as FindingRow['clearReason'],
    actedBy: text(row.acted_by),
    actedAt: text(row.acted_at),
    resentCommentId: text(row.resent_comment_id),
    contentHash: text(row.content_hash),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

type Ready = () => Promise<void>;

export class SqlFindingStore implements FindingStore {
  constructor(
    private readonly sql: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async get(id: string): Promise<FindingRow | null> {
    await this.ready();
    const [row] = await this.sql.rows(`${SELECT} WHERE id = ?`, [id]);
    return row ? fromRow(row) : null;
  }

  async forIssue(issueKey: string): Promise<FindingRow[]> {
    await this.ready();
    return (await this.sql.rows(`${SELECT} WHERE issue_key = ?`, [issueKey])).map(fromRow);
  }

  async openInProject(projectKey: string, sinceIso: string): Promise<FindingRow[]> {
    await this.ready();
    const rows = await this.sql.rows(
      `${SELECT} WHERE project_key = ? AND status = 'open' AND (kind = 'silent_outside' OR created_at >= ?) ORDER BY created_at DESC LIMIT 500`,
      [projectKey, sinceIso],
    );
    return rows.map(fromRow);
  }

  async madePublicComments(issueKey: string): Promise<Set<string>> {
    await this.ready();
    const rows = await this.sql.rows(
      `SELECT comment_id FROM finding WHERE issue_key = ? AND clear_reason = 'made_public'`,
      [issueKey],
    );
    return new Set(rows.map((r) => String(r.comment_id)));
  }

  async save(row: FindingRow): Promise<void> {
    await this.ready();
    const updates = COLUMNS.filter((c) => c !== 'id')
      .map((c) => `${c} = VALUES(${c})`)
      .join(', ');
    await this.sql.run(
      `INSERT INTO finding (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${updates}`,
      toParams(row),
    );
  }

  async deleteOlderThan(iso: string): Promise<number> {
    await this.ready();
    return this.sql.run('DELETE FROM finding WHERE created_at < ?', [iso]);
  }
}

function answerOf(value: unknown): LlmAnswer | null {
  try {
    const parsed = JSON.parse(String(value)) as Partial<LlmAnswer>;
    const verdicts = ['customer', 'colleague', 'unsure'];
    return typeof parsed.quote === 'string' && verdicts.includes(String(parsed.verdict))
      ? { verdict: parsed.verdict as LlmAnswer['verdict'], quote: parsed.quote }
      : null;
  } catch {
    return null;
  }
}

export class SqlCache implements CachePort {
  constructor(
    private readonly sql: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async get(hash: string): Promise<LlmAnswer | null | undefined> {
    await this.ready();
    const [row] = await this.sql.rows('SELECT result FROM llm_cache WHERE content_hash = ?', [
      hash,
    ]);
    if (!row) return undefined;
    return row.result === null || row.result === undefined ? null : answerOf(row.result);
  }

  async set(hash: string, answer: LlmAnswer | null, now: string): Promise<void> {
    await this.ready();
    await this.sql.run(
      'INSERT INTO llm_cache (content_hash, rules_version, result, created_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE result = VALUES(result), created_at = VALUES(created_at)',
      [hash, RULES_VERSION, answer ? JSON.stringify(answer) : null, now],
    );
  }
}

export class SqlUsage implements UsagePort {
  constructor(
    private readonly sql: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async count(day: string): Promise<number> {
    await this.ready();
    const [row] = await this.sql.rows('SELECT llm_calls FROM usage_day WHERE day = ?', [day]);
    return row ? Number(row.llm_calls) : 0;
  }

  async increment(day: string): Promise<void> {
    await this.ready();
    await this.sql.run(
      'INSERT INTO usage_day (day, llm_calls) VALUES (?, 1) ON DUPLICATE KEY UPDATE llm_calls = llm_calls + 1',
      [day],
    );
  }
}
```

`apps/forge/src/infra/forge-sql.ts`:
```ts
import { migrationRunner, sql, type UpdateQueryResponse } from '@forge/sql';
import { MIGRATIONS, type SqlRunner } from './sql';

export const forgeSql: SqlRunner = {
  async rows(statement, params = []) {
    const result = await sql
      .prepare<Record<string, unknown>>(statement)
      .bindParams(...params)
      .execute();
    return result.rows;
  },
  async run(statement, params = []) {
    const result = await sql
      .prepare<UpdateQueryResponse>(statement)
      .bindParams(...params)
      .execute();
    return Number((result.rows as Partial<UpdateQueryResponse> | undefined)?.affectedRows ?? 0);
  },
};

let ready: Promise<void> | null = null;

/** Runs pending migrations once per function instance; a failure is retried on the next call. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    for (const [name, statement] of MIGRATIONS) migrationRunner.enqueue(name, statement);
    ready = migrationRunner.run().then(
      (applied) => {
        if (applied.length > 0) {
          console.log(JSON.stringify({ level: 'info', message: 'migrations applied', applied }));
        }
      },
      (error: unknown) => {
        ready = null;
        throw error;
      },
    );
  }
  return ready;
}
```

`apps/forge/src/infra/kvs.ts`:
```ts
import { kvs } from '@forge/kvs';
import {
  type GlobalSettings,
  type Health,
  type ProjectSettings,
  readGlobalSettings,
  readHealth,
  readProjectSettings,
} from '../domain/settings';
import { KVS_KEYS } from '../keys';
import type { SettingsPort } from '../ports';

/** A key-value store with the two calls Earshot uses; @forge/kvs in production. */
export interface KeyValue {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export const forgeKeyValue: KeyValue = {
  get: (key) => kvs.get(key),
  set: async (key, value) => {
    await kvs.set(key, value as never);
  },
};

export class KvsSettings implements SettingsPort {
  constructor(private readonly store: KeyValue) {}

  async project(projectKey: string): Promise<ProjectSettings> {
    return readProjectSettings(await this.store.get(KVS_KEYS.project(projectKey)));
  }

  async saveProject(projectKey: string, settings: ProjectSettings): Promise<void> {
    await this.store.set(KVS_KEYS.project(projectKey), settings);
  }

  async global(): Promise<GlobalSettings> {
    return readGlobalSettings(await this.store.get(KVS_KEYS.global));
  }

  async saveGlobal(settings: GlobalSettings): Promise<void> {
    await this.store.set(KVS_KEYS.global, settings);
  }

  async health(): Promise<Health> {
    return readHealth(await this.store.get(KVS_KEYS.health));
  }

  async saveHealth(health: Health): Promise<void> {
    await this.store.set(KVS_KEYS.health, health);
  }
}
```

`apps/forge/src/infra/jira.ts`:
```ts
import api, { type Route } from '@forge/api';
import type { Identity } from '../ports';

export interface Reply {
  status: number;
  body: unknown;
}

export interface JiraClient {
  request(path: Route, init?: { method?: string; body?: unknown }): Promise<Reply>;
}

export type JiraAs = (identity: Identity) => JiraClient;

export class JiraError extends Error {
  constructor(
    readonly status: number,
    what: string,
  ) {
    super(`${what} failed with HTTP ${status}`);
    this.name = 'JiraError';
  }
}

export const forgeJiraAs: JiraAs = (identity) => ({
  async request(path, init = {}) {
    const client = identity === 'app' ? api.asApp() : api.asUser();
    const response = await client.requestJira(path, {
      method: init.method ?? 'GET',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    const raw = await response.text();
    let body: unknown = null;
    if (raw !== '') {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    return { status: response.status, body };
  },
});

export const ok = (reply: Reply) => reply.status >= 200 && reply.status < 300;
```

`apps/forge/src/infra/jira-ports.ts`:
```ts
import { route } from '@forge/api';
import type { EarshotProperty } from '../domain/finding';
import {
  ISSUE_KEY_RE,
  mapSnapshot,
  type RawComment,
  type RawHistory,
  type RawIssue,
  type RawStatus,
  type RequestSnapshot,
} from '../domain/jsm-map';
import { PROPERTY_KEY } from '../keys';
import type {
  FindingStore,
  Identity,
  Logger,
  PosterPort,
  ProjectsPort,
  PropertyPort,
  RequestPort,
  SearchPort,
  ServiceProject,
  VisibleIssue,
} from '../ports';
import { errorName } from '../services/errors';
import { type JiraAs, type JiraClient, JiraError, ok } from './jira';

/** Long requests are read in pages; past this many pages the oldest part is left out. */
const MAX_PAGES = 5;

async function pages<T>(
  jira: JiraClient,
  page: (start: number) => ReturnType<typeof route>,
  list: (body: Record<string, unknown>) => unknown,
  what: string,
): Promise<T[] | null> {
  const all: T[] = [];
  for (let n = 0, start = 0; n < MAX_PAGES; n += 1) {
    const reply = await jira.request(page(start));
    if (reply.status === 404 || reply.status === 403) return null;
    if (!ok(reply)) throw new JiraError(reply.status, what);
    const body = (reply.body ?? {}) as Record<string, unknown>;
    const items = list(body);
    if (!Array.isArray(items) || items.length === 0) break;
    all.push(...(items as T[]));
    start += items.length;
    const total = typeof body.total === 'number' ? body.total : null;
    if (body.isLast === true || body.isLastPage === true || (total !== null && start >= total)) {
      break;
    }
  }
  return all;
}

export class ForgeRequests implements RequestPort {
  constructor(
    private readonly jiraAs: JiraAs,
    private readonly findings: FindingStore,
  ) {}

  async load(issueKey: string, identity: Identity): Promise<RequestSnapshot | null> {
    if (!ISSUE_KEY_RE.test(issueKey)) return null;
    const jira = this.jiraAs(identity);
    const issueReply = await jira.request(
      route`/rest/api/3/issue/${issueKey}?fields=*all&expand=names`,
    );
    if (issueReply.status === 404 || issueReply.status === 403) return null;
    if (!ok(issueReply)) throw new JiraError(issueReply.status, 'issue read');
    const issue = issueReply.body as RawIssue;
    // Not a service request (or not visible as one): servicedeskapi answers 404.
    const statuses = await pages<RawStatus>(
      jira,
      (start) => route`/rest/servicedeskapi/request/${issueKey}/status?start=${start}&limit=50`,
      (body) => body.values,
      'status history read',
    );
    if (statuses === null) return null;
    const histories = await pages<RawHistory>(
      jira,
      (start) => route`/rest/api/3/issue/${issueKey}/changelog?startAt=${start}&maxResults=100`,
      (body) => body.values,
      'changelog read',
    );
    const comments = await pages<RawComment>(
      jira,
      (start) =>
        route`/rest/api/3/issue/${issueKey}/comment?startAt=${start}&maxResults=100&orderBy=created`,
      (body) => body.comments,
      'comment read',
    );
    return mapSnapshot({
      issue,
      statuses,
      histories: histories ?? [],
      comments: comments ?? [],
      madePublic: await this.findings.madePublicComments(issue.key),
    });
  }
}

export class ForgePoster implements PosterPort {
  constructor(private readonly jiraAs: JiraAs) {}

  async postPublic(issueKey: string, text: string): Promise<string> {
    const reply = await this.jiraAs('user').request(
      route`/rest/servicedeskapi/request/${issueKey}/comment`,
      { method: 'POST', body: { body: text, public: true } },
    );
    if (!ok(reply)) throw new JiraError(reply.status, 'reply post');
    return String((reply.body as { id?: unknown } | null)?.id ?? '');
  }
}

const OPEN_REQUESTS_JQL =
  '"Request Type" is not EMPTY AND statusCategory != Done ORDER BY updated DESC';

export class ForgeSearch implements SearchPort {
  constructor(private readonly jiraAs: JiraAs) {}

  async visible(keys: string[]): Promise<Map<string, VisibleIssue>> {
    const found = new Map<string, VisibleIssue>();
    const valid = keys.filter((k) => ISSUE_KEY_RE.test(k));
    for (let i = 0; i < valid.length; i += 100) {
      // Bulk fetch as the user returns only the requests that user may see.
      const reply = await this.jiraAs('user').request(route`/rest/api/3/issue/bulkfetch`, {
        method: 'POST',
        body: { issueIdsOrKeys: valid.slice(i, i + 100), fields: ['summary', 'status'] },
      });
      if (!ok(reply)) throw new JiraError(reply.status, 'visibility check');
      const issues = ((reply.body as { issues?: unknown[] } | null)?.issues ?? []) as {
        key: string;
        fields?: { summary?: string; status?: { statusCategory?: { key?: string } } };
      }[];
      for (const issue of issues) {
        found.set(issue.key, {
          key: issue.key,
          summary: issue.fields?.summary ?? '',
          done: issue.fields?.status?.statusCategory?.key === 'done',
        });
      }
    }
    return found;
  }

  async openRequests(limit: number): Promise<string[]> {
    const keys: string[] = [];
    let nextPageToken: string | undefined;
    while (keys.length < limit) {
      const reply = await this.jiraAs('app').request(route`/rest/api/3/search/jql`, {
        method: 'POST',
        body: {
          jql: OPEN_REQUESTS_JQL,
          fields: ['key'],
          maxResults: Math.min(100, limit - keys.length),
          ...(nextPageToken ? { nextPageToken } : {}),
        },
      });
      if (!ok(reply)) throw new JiraError(reply.status, 'open request search');
      const body = (reply.body ?? {}) as { issues?: { key: string }[]; nextPageToken?: string };
      keys.push(...(body.issues ?? []).map((i) => i.key));
      if (!body.nextPageToken || (body.issues ?? []).length === 0) break;
      nextPageToken = body.nextPageToken;
    }
    return keys.slice(0, limit);
  }
}

export class ForgeProperty implements PropertyPort {
  constructor(
    private readonly jiraAs: JiraAs,
    private readonly log: Logger,
  ) {}

  /** A failed write is logged, never thrown: the finding itself is already saved. */
  async set(issueKey: string, value: EarshotProperty): Promise<void> {
    try {
      const reply = await this.jiraAs('app').request(
        route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`,
        { method: 'PUT', body: value },
      );
      if (!ok(reply))
        this.log.warn('issue property write failed', { issueKey, status: reply.status });
    } catch (error) {
      this.log.warn('issue property write failed', { issueKey, error: errorName(error) });
    }
  }
}

export class ForgeProjects implements ProjectsPort {
  constructor(private readonly jiraAs: JiraAs) {}

  async serviceProjects(): Promise<ServiceProject[]> {
    const reply = await this.jiraAs('user').request(
      route`/rest/servicedeskapi/servicedesk?limit=100`,
    );
    if (!ok(reply)) throw new JiraError(reply.status, 'service project list');
    const values = ((reply.body as { values?: unknown[] } | null)?.values ?? []) as {
      projectKey?: string;
      projectName?: string;
    }[];
    return values.flatMap((v) =>
      v.projectKey ? [{ key: v.projectKey, name: v.projectName ?? v.projectKey }] : [],
    );
  }
}
```

`apps/forge/src/infra/llm.ts`:
```ts
import type { LlmRequest } from '@earshot/engine';
import { chat, list } from '@forge/llm';
import type { LlmPort } from '../ports';

/** Used only when list() offers no active Haiku. */
export const FALLBACK_MODEL = 'claude-sonnet-4-6';

type Version = [number, number, number];

/** [major, minor, date] from a name such as claude-haiku-5-5 or claude-haiku-4-5-20251001. */
export function haikuVersion(name: string): Version | null {
  const match = /^claude-haiku-(\d+)(?:-(\d{1,2}))?(?:-(\d{8}))?$/.exec(name);
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

const compare = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The newest active Haiku (spec §8.1: Claude Haiku via Forge LLM). */
export function chooseModel(models: { model: string; status: string }[]): string {
  let best: { name: string; version: Version } | null = null;
  for (const m of models) {
    if (m.status.toLowerCase() !== 'active') continue;
    const version = haikuVersion(m.model);
    if (version && (!best || compare(version, best.version) > 0)) {
      best = { name: m.model, version };
    }
  }
  return best?.name ?? FALLBACK_MODEL;
}

const MODEL_TTL_MS = 3_600_000;

export class ForgeLlm implements LlmPort {
  private model: { name: string; at: number } | null = null;

  private async pick(): Promise<string> {
    if (this.model && Date.now() - this.model.at < MODEL_TTL_MS) return this.model.name;
    const { models } = await list();
    const name = chooseModel(models.map((m) => ({ model: m.model, status: m.status })));
    this.model = { name, at: Date.now() };
    return name;
  }

  async complete(request: LlmRequest): Promise<string> {
    const response = await chat({
      model: await this.pick(),
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user },
      ],
      max_completion_tokens: request.maxOutputTokens,
    });
    const content = response.choices[0]?.message.content ?? '';
    return typeof content === 'string' ? content : content.map((part) => part.text).join('');
  }
}
```

`apps/forge/src/infra/platform.ts`:
```ts
import { Queue } from '@forge/events';
import { publishGlobal } from '@forge/realtime';
import { QUEUES, REALTIME_CHANNEL } from '../keys';
import type { ConfirmJob, LiveEvent, Logger, QueuePort, RealtimePort } from '../ports';
import { errorName } from '../services/errors';

/** One JSON line per log entry; never note text, names or emails. */
export const consoleLog: Logger = {
  info: (message, data) => console.log(JSON.stringify({ level: 'info', message, ...data })),
  warn: (message, data) => console.warn(JSON.stringify({ level: 'warn', message, ...data })),
};

export class ForgeQueue implements QueuePort {
  private readonly queue = new Queue({ key: QUEUES.confirm });

  async pushConfirm(job: ConfirmJob): Promise<void> {
    // One job at a time per request, so two notes on one request never race.
    await this.queue.push({ body: { ...job }, concurrency: { key: job.issueKey, limit: 1 } });
  }
}

export class ForgeRealtime implements RealtimePort {
  constructor(private readonly log: Logger) {}

  /** A failed publish never stops the work: panels also refresh on open and on demand. */
  async publish(event: LiveEvent): Promise<void> {
    try {
      const result = await publishGlobal(REALTIME_CHANNEL, { ...event });
      if ((result as { errors?: unknown }).errors) this.log.warn('realtime publish failed');
    } catch (error) {
      this.log.warn('realtime publish failed', { error: errorName(error) });
    }
  }
}
```

`apps/forge/src/infra/deps.ts`:
```ts
import type { Deps } from '../ports';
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
  };
}
```

- [ ] **Step 4: Run the tests and the whole check**

Run: `npx vitest run apps/forge/test/infra`
Expected: PASS (25 tests).

Run: `npm run check`
Expected: lint and build clean, 163 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/forge/src/infra apps/forge/test/infra
git commit -m "feat(forge): Forge adapters for SQL, KVS, Jira, the language model, the queue and Realtime

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Trigger handlers, resolvers and entry points

**Files:**
- Create: `apps/forge/src/handlers/context.ts`, `apps/forge/src/handlers/respond.ts`, `apps/forge/src/handlers/triggers.ts`, `apps/forge/src/handlers/resolvers.ts`, `apps/forge/src/index.ts`
- Test: `apps/forge/test/handlers/triggers.test.ts`, `apps/forge/test/handlers/resolvers.test.ts`, `apps/forge/test/index.test.ts`

**Interfaces:**
- Consumes: the services of Tasks 5 to 7, `forgeDeps` and `ensureSchema` (Task 8), `ISSUE_KEY_RE` (Task 3), `PROJECT_KEY_RE` (Task 2).
- Produces:
  - `panelContext(context) → {issueKey, accountId}`, `queueContext(context) → {projectKey, accountId}`, `field(payload, name)`.
  - `Reply<T> = {ok: true, data: T} | {ok: false, error: string}`, `GENERIC_ERROR`, `respond(log, what, run)`.
  - `handleCommented(event, deps)`, `handleCommentDeleted`, `handleIssueUpdated`, `handleConfirm`, `handleDaily(deps)`: each returns `undefined` and never throws (no Forge retry; the panel recomputes on open).
  - `Call {payload, context}`, `panelCalls(makeDeps)` with `getPanel`, `preview`, `repost`, `dismiss`; `queueCalls(makeDeps)` with `list`; `adminCalls(makeDeps)` with `getAdmin`, `getProjectSettings`, `saveProjectSettings`, `saveGlobalSettings`.
  - `src/index.ts` exports exactly the nine handler names the manifest lists.

The admin resolver needs no extra permission check: Jira shows `jira:adminPage` to Jira administrators only.

- [ ] **Step 1: Write the failing tests**

`apps/forge/test/handlers/triggers.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleCommentDeleted,
  handleCommented,
  handleConfirm,
  handleDaily,
  handleIssueUpdated,
} from '../../src/handlers/triggers';
import { addRequest, comment, type Fakes, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
  addRequest(f, { comments: [comment('101', NOTE)] });
});

describe('trigger handlers', () => {
  it('turns a comment event into a finding', async () => {
    await handleCommented(
      { issue: { id: '10001', key: 'HR-1' }, comment: { id: '101', jsdPublic: false } },
      f.deps,
    );
    expect(f.findings.rows.get('u:101')?.status).toBe('open');
  });

  it('logs and skips an event of an unexpected shape', async () => {
    await handleCommented({ issue: { key: 'not a key' } }, f.deps);
    expect(f.logs).toContainEqual({
      level: 'warn',
      message: 'comment: unexpected event shape',
      data: undefined,
    });
  });

  it('never throws back to Forge, so the event is not retried', async () => {
    f.deps.requests.load = async () => {
      throw new Error('HTTP 500 for Maria Lopez');
    };
    await expect(
      handleCommented({ issue: { key: 'HR-1' }, comment: { id: '101' } }, f.deps),
    ).resolves.toBeUndefined();
    expect(JSON.stringify(f.logs)).not.toContain('Maria');
  });

  it('handles a deleted comment without an issue in the event', async () => {
    await handleCommented({ issue: { key: 'HR-1' }, comment: { id: '101' } }, f.deps);
    f.requests.get('HR-1')?.comments.splice(0);
    await handleCommentDeleted({ comment: { id: '101' } }, f.deps);
    expect(f.findings.rows.get('u:101')?.clearReason).toBe('deleted');
  });

  it('reacts to status and resolution changes only', async () => {
    await handleIssueUpdated(
      { issue: { key: 'HR-1' }, changelog: { items: [{ field: 'summary' }] } },
      f.deps,
    );
    expect(f.logs.at(-1)).toMatchObject({ message: 'issue updated', data: { result: 'ignored' } });
    await handleIssueUpdated(
      { issue: { key: 'HR-1' }, changelog: { items: [{ field: 'resolution' }] } },
      f.deps,
    );
    expect(f.logs.at(-1)).toMatchObject({ message: 'issue updated', data: { result: 0 } });
  });

  it('reads the queue job from the event body', async () => {
    await handleConfirm({ body: { issueKey: 'HR-1', commentId: '101' } }, f.deps);
    expect(f.findings.rows.get('u:101')?.status).toBe('open');
  });

  it('logs the daily sweep counts', async () => {
    await handleDaily(f.deps);
    expect(f.logs.at(-1)).toMatchObject({ message: 'daily sweep', data: { scanned: 0 } });
  });
});
```

`apps/forge/test/handlers/resolvers.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { adminCalls, panelCalls, queueCalls } from '../../src/handlers/resolvers';
import { GENERIC_ERROR } from '../../src/handlers/respond';
import { onComment } from '../../src/services/notes';
import { addRequest, comment, type Fakes, issue, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';
const panelContext = (key: string) => ({
  accountId: 'acc-agent',
  extension: { issue: { id: '10001', key } },
});

let f: Fakes;
beforeEach(async () => {
  f = makeFakes();
  addRequest(f, { comments: [comment('101', NOTE)] });
  addRequest(f, { issue: issue('HR-2'), comments: [comment('102', NOTE)] });
  await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
  await onComment({ issueKey: 'HR-2', commentId: '102' }, f.deps);
});

describe('panel resolver', () => {
  it('takes the request from the Forge context, never from the payload', async () => {
    const calls = panelCalls(() => f.deps);
    const reply = await calls.repost?.({
      payload: { findingId: 'u:102', text: 'Hi Maria', issueKey: 'HR-2' },
      context: panelContext('HR-1'),
    });
    expect(reply).toEqual({
      ok: false,
      error: 'This warning is no longer open. Refresh the panel.',
    });
    expect(f.posted).toEqual([]);
  });

  it('answers a missing context with a safe message', async () => {
    const reply = await panelCalls(() => f.deps).getPanel?.({ payload: {}, context: {} });
    expect(reply).toEqual({ ok: false, error: 'Open Earshot from a Jira request.' });
  });

  it('hides unexpected errors behind a generic message and logs only the error name', async () => {
    f.deps.requests.load = async () => {
      throw new TypeError('secret note text');
    };
    const reply = await panelCalls(() => f.deps).getPanel?.({
      payload: {},
      context: panelContext('HR-1'),
    });
    expect(reply).toEqual({ ok: false, error: GENERIC_ERROR });
    expect(f.logs.at(-1)).toEqual({
      level: 'warn',
      message: 'panel read failed',
      data: { error: 'TypeError' },
    });
  });
});

describe('queue resolver', () => {
  it('lists the project from the context', async () => {
    const reply = (await queueCalls(() => f.deps).list?.({
      payload: { days: 7 },
      context: { accountId: 'acc-agent', extension: { project: { key: 'HR' } } },
    })) as { ok: true; data: { days: number; unseen: unknown[] } };
    expect(reply.ok).toBe(true);
    expect(reply.data.days).toBe(7);
    expect(reply.data.unseen).toHaveLength(2);
  });
});

describe('admin resolver', () => {
  it('rejects bad settings with the reason', async () => {
    const reply = await adminCalls(() => f.deps).saveGlobalSettings?.({
      payload: { settings: { llmEnabled: true, dailyCap: 'lots' } },
      context: { accountId: 'acc-admin' },
    });
    expect(reply).toEqual({
      ok: false,
      error: 'The daily cap must be a whole number from 0 to 5000.',
    });
  });
});
```

`apps/forge/test/index.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

// Forge packages need the Forge runtime when they load; replace each with a stand-in.
vi.mock('@forge/kvs', () => ({ kvs: {} }));
vi.mock('@forge/llm', () => ({ chat: vi.fn(), list: vi.fn() }));
vi.mock('@forge/sql', () => ({ sql: {}, migrationRunner: { enqueue: vi.fn(), run: vi.fn() } }));
vi.mock('@forge/events', () => ({ Queue: class {} }));
vi.mock('@forge/realtime', () => ({ publishGlobal: vi.fn() }));
vi.mock('@forge/api', () => ({ default: {}, route: vi.fn() }));
vi.mock('@forge/resolver', () => ({
  default: class {
    names: string[] = [];
    define(name: string) {
      this.names.push(name);
    }
    getDefinitions() {
      return this.names;
    }
  },
}));

describe('index', () => {
  it('exports every handler the manifest names', async () => {
    const index = (await import('../src/index')) as Record<string, unknown>;
    const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8')) as {
      modules: { function: { handler: string }[] };
    };
    const missing = manifest.modules.function
      .map((f) => f.handler.replace(/^index\./, ''))
      .filter((name) => index[name] === undefined);
    expect(missing).toEqual([]);
  });

  it('defines the resolver calls the front ends invoke', async () => {
    const index = (await import('../src/index')) as Record<string, unknown>;
    expect(index.panelResolver).toEqual(['getPanel', 'preview', 'repost', 'dismiss']);
    expect(index.queueResolver).toEqual(['list']);
    expect(index.adminResolver).toEqual([
      'getAdmin',
      'getProjectSettings',
      'saveProjectSettings',
      'saveGlobalSettings',
    ]);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/handlers apps/forge/test/index.test.ts`
Expected: FAIL, `Cannot find module` for `../../src/handlers/triggers`, `../../src/handlers/resolvers` and `../src/index`.

- [ ] **Step 3: Write the handlers and the entry file**

`apps/forge/src/handlers/context.ts`:
```ts
import { z } from 'zod';
import { ISSUE_KEY_RE } from '../domain/jsm-map';
import { PROJECT_KEY_RE } from '../domain/settings';
import { UserError } from '../services/errors';

const Account = z.looseObject({ accountId: z.string().min(1).max(128) });

const PanelContextSchema = Account.extend({
  extension: z.looseObject({ issue: z.looseObject({ key: z.string().regex(ISSUE_KEY_RE) }) }),
});

const QueueContextSchema = Account.extend({
  extension: z.looseObject({ project: z.looseObject({ key: z.string().regex(PROJECT_KEY_RE) }) }),
});

/** Reads the request from the Forge context, never from the payload the browser sends. */
export function panelContext(context: unknown): { issueKey: string; accountId: string } {
  const parsed = PanelContextSchema.safeParse(context);
  if (!parsed.success) throw new UserError('Open Earshot from a Jira request.');
  return { issueKey: parsed.data.extension.issue.key, accountId: parsed.data.accountId };
}

export function queueContext(context: unknown): { projectKey: string; accountId: string } {
  const parsed = QueueContextSchema.safeParse(context);
  if (!parsed.success) throw new UserError('Open Customer blind spots from a service project.');
  return { projectKey: parsed.data.extension.project.key, accountId: parsed.data.accountId };
}

/** A string field of the payload, or undefined. */
export function field(payload: unknown, name: string): unknown {
  return typeof payload === 'object' && payload !== null
    ? (payload as Record<string, unknown>)[name]
    : undefined;
}
```

`apps/forge/src/handlers/respond.ts`:
```ts
import type { Logger } from '../ports';
import { errorName, UserError } from '../services/errors';

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

export const GENERIC_ERROR = 'Earshot could not finish this. Nothing was changed. Try again.';

/** Every resolver call answers with data or a safe message; other errors are logged by name. */
export async function respond<T>(
  log: Logger,
  what: string,
  run: () => Promise<T>,
): Promise<Reply<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    log.warn(`${what} failed`, { error: errorName(error) });
    return { ok: false, error: GENERIC_ERROR };
  }
}
```

`apps/forge/src/handlers/triggers.ts`:
```ts
import { z } from 'zod';
import { ISSUE_KEY_RE } from '../domain/jsm-map';
import type { ConfirmJob, Deps } from '../ports';
import { confirmNote } from '../services/confirm';
import { dailySweep } from '../services/daily';
import { errorName } from '../services/errors';
import { onComment, onCommentRemoved, onResolved } from '../services/notes';

const IssueRef = z.looseObject({ id: z.string().optional(), key: z.string().regex(ISSUE_KEY_RE) });

const CommentedEvent = z.looseObject({
  issue: IssueRef,
  comment: z.looseObject({ id: z.string().min(1) }),
});

const DeletedEvent = z.looseObject({
  issue: IssueRef.optional(),
  comment: z.looseObject({ id: z.string().min(1) }),
});

const UpdatedEvent = z.looseObject({
  issue: IssueRef,
  changelog: z
    .looseObject({ items: z.array(z.looseObject({ field: z.string().optional() })) })
    .optional(),
});

const ConfirmBody = z.object({ issueKey: z.string().regex(ISSUE_KEY_RE), commentId: z.string() });

async function handle<T>(
  name: string,
  event: unknown,
  schema: z.ZodType<T>,
  deps: Deps,
  run: (input: T) => Promise<unknown>,
): Promise<undefined> {
  const parsed = schema.safeParse(event);
  if (!parsed.success) {
    deps.log.warn(`${name}: unexpected event shape`);
    return undefined;
  }
  try {
    deps.log.info(name, { result: (await run(parsed.data)) as never });
  } catch (error) {
    // No retry: the panel recomputes from Jira when it opens (spec §11).
    deps.log.warn(`${name} failed`, { error: errorName(error) });
  }
  return undefined;
}

export const handleCommented = (event: unknown, deps: Deps) =>
  handle('comment', event, CommentedEvent, deps, (e) =>
    onComment({ issueKey: e.issue.key, commentId: e.comment.id }, deps),
  );

export const handleCommentDeleted = (event: unknown, deps: Deps) =>
  handle('comment deleted', event, DeletedEvent, deps, (e) =>
    onCommentRemoved({ issueKey: e.issue?.key ?? null, commentId: e.comment.id }, deps),
  );

export const handleIssueUpdated = (event: unknown, deps: Deps) =>
  handle('issue updated', event, UpdatedEvent, deps, async (e) => {
    const fields = (e.changelog?.items ?? []).map((i) => i.field);
    if (!fields.includes('status') && !fields.includes('resolution')) return 'ignored';
    return onResolved(e.issue.key, deps);
  });

export const handleConfirm = (event: unknown, deps: Deps) =>
  handle('confirm', field(event), ConfirmBody, deps, (job: ConfirmJob) => confirmNote(job, deps));

export async function handleDaily(deps: Deps): Promise<void> {
  try {
    deps.log.info('daily sweep', await dailySweep(deps));
  } catch (error) {
    deps.log.warn('daily sweep failed', { error: errorName(error) });
  }
}

/** The queue event carries the job in `body`. */
function field(event: unknown): unknown {
  return typeof event === 'object' && event !== null
    ? (event as { body?: unknown }).body
    : undefined;
}
```

`apps/forge/src/handlers/resolvers.ts`:
```ts
import type { Deps } from '../ports';
import {
  getAdmin,
  getProjectSettings,
  saveGlobalSettings,
  saveProjectSettings,
} from '../services/admin';
import { listBlindSpots } from '../services/blindspots';
import { dismiss, getPanel, preview, repost } from '../services/panel';
import { field, panelContext, queueContext } from './context';
import { respond } from './respond';

/** A resolver call as Forge passes it: the browser's payload and the trusted context. */
export interface Call {
  payload: unknown;
  context: unknown;
}

type Definitions = Record<string, (call: Call) => Promise<unknown>>;

const text = (value: unknown) => (typeof value === 'string' ? value : '');

export function panelCalls(makeDeps: () => Deps): Definitions {
  const call =
    <T>(what: string, run: (c: Call, d: Deps) => Promise<T>) =>
    (c: Call) => {
      const deps = makeDeps();
      return respond(deps.log, what, () => run(c, deps));
    };
  return {
    getPanel: call('panel read', (c, d) => getPanel(panelContext(c.context), d)),
    preview: call('preview', (c, d) =>
      preview(panelContext(c.context), text(field(c.payload, 'findingId')), d),
    ),
    repost: call('repost', (c, d) =>
      repost(
        panelContext(c.context),
        text(field(c.payload, 'findingId')),
        text(field(c.payload, 'text')),
        d,
      ),
    ),
    dismiss: call('dismiss', (c, d) =>
      dismiss(
        panelContext(c.context),
        text(field(c.payload, 'findingId')),
        text(field(c.payload, 'reason')),
        d,
      ),
    ),
  };
}

export function queueCalls(makeDeps: () => Deps): Definitions {
  return {
    list: (c) => {
      const deps = makeDeps();
      return respond(deps.log, 'blind spots', () =>
        listBlindSpots(queueContext(c.context).projectKey, field(c.payload, 'days'), deps),
      );
    },
  };
}

export function adminCalls(makeDeps: () => Deps): Definitions {
  const call =
    <T>(what: string, run: (c: Call, d: Deps) => Promise<T>) =>
    (c: Call) => {
      const deps = makeDeps();
      return respond(deps.log, what, () => run(c, deps));
    };
  return {
    getAdmin: call('admin read', (_c, d) => getAdmin(d)),
    getProjectSettings: call('settings read', (c, d) =>
      getProjectSettings(field(c.payload, 'projectKey'), d),
    ),
    saveProjectSettings: call('settings save', (c, d) =>
      saveProjectSettings(field(c.payload, 'projectKey'), field(c.payload, 'settings'), d),
    ),
    saveGlobalSettings: call('global settings save', (c, d) =>
      saveGlobalSettings(field(c.payload, 'settings'), d),
    ),
  };
}
```

`apps/forge/src/index.ts`:
```ts
import Resolver from '@forge/resolver';
import { adminCalls, type Call, panelCalls, queueCalls } from './handlers/resolvers';
import {
  handleCommentDeleted,
  handleCommented,
  handleConfirm,
  handleDaily,
  handleIssueUpdated,
} from './handlers/triggers';
import { forgeDeps } from './infra/deps';
import { ensureSchema } from './infra/forge-sql';

export const onCommented = (event: unknown) => handleCommented(event, forgeDeps());
export const onCommentDeleted = (event: unknown) => handleCommentDeleted(event, forgeDeps());
export const onIssueUpdated = (event: unknown) => handleIssueUpdated(event, forgeDeps());
export const confirmConsumer = (event: unknown) => handleConfirm(event, forgeDeps());
export const dailySweep = () => handleDaily(forgeDeps());

/** Install and upgrade: create the tables before the first comment arrives. */
export async function onLifecycle(): Promise<void> {
  await ensureSchema();
}

function resolverOf(calls: Record<string, (call: Call) => Promise<unknown>>) {
  const resolver = new Resolver();
  for (const [name, run] of Object.entries(calls)) {
    resolver.define(name, ({ payload, context }) => run({ payload, context }) as never);
  }
  return resolver.getDefinitions();
}

export const panelResolver = resolverOf(panelCalls(forgeDeps));
export const queueResolver = resolverOf(queueCalls(forgeDeps));
export const adminResolver = resolverOf(adminCalls(forgeDeps));
```

- [ ] **Step 4: Run the tests and the whole check**

Run: `npx vitest run apps/forge/test/handlers apps/forge/test/index.test.ts`
Expected: PASS (14 tests).

Run: `npm run check`
Expected: lint and build clean, 177 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/forge/src/handlers apps/forge/src/index.ts apps/forge/test/handlers apps/forge/test/index.test.ts
git commit -m "feat(forge): trigger handlers, resolvers and entry points

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: The issue panel, the blind-spots page and the admin page

**Files:**
- Create: `apps/forge/src/frontend/view.ts`, `apps/forge/src/frontend/panel.tsx`, `apps/forge/src/frontend/queue.tsx`, `apps/forge/src/frontend/admin.tsx`
- Modify: `apps/forge/test/manifest.test.ts` (resources test)
- Test: `apps/forge/test/frontend/view.test.ts`

**Interfaces:**
- Consumes: resolver names from Task 9; types `PanelState`, `FindingView` (Task 7), `BlindSpots`, `BlindSpotRow` (Task 7), `AdminState` (Task 7), `GlobalSettings`, `ProjectSettings` (Task 2); `REALTIME_CHANNEL` (Task 1); `DISMISS_REASONS` (Task 2). The front ends import types only from the back end, plus `keys.ts`.
- Produces: `EXPECTATION_LOZENGE`, `DISMISS_OPTIONS`, `WINDOW_OPTIONS`, `unwrap(reply)`, `authorLabel(kind)`, `warningTitle(firstName)` (spec §6.1 wording: "Dana won't see this: it's an internal note"), `ageText(days)`, `liveEventOf(payload)`, `sameIssue(a, b)`.

Screens:
- **Panel.** Tabs "Warnings (n)" and "Customer's view". Each unseen reply is a warning box with the quote, the reasons, an author lozenge for automation, agents and apps, a "Checked by rules only" lozenge in rules-only mode, and the buttons **Post as reply to customer** (a modal with the editable, sanitised draft and what was left out) and **Not for the customer** (a modal with the three reasons). Silent outside shows as an information box with **Not silent**. The panel reloads on a Realtime event for its issue, every 30 seconds, after each action and on **Refresh**.
- **Customer blind spots** (queue page). A 7, 30 or 90 day window; "Replies the customer never saw" (resolved first, then newest) and "Busy inside, silent outside" (longest waiting first), each with the request, its evidence and its age.
- **Admin page.** Tabs Projects (notification switches copied from the project's Customer notifications settings, N and M), Language model (on or off, daily cap), Health (calls today against the cap, and the last time and reason triage ran on rules alone).

- [ ] **Step 1: Write the failing tests**

`apps/forge/test/frontend/view.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { DISMISS_REASONS } from '../../src/domain/finding';
import {
  ageText,
  authorLabel,
  DISMISS_OPTIONS,
  liveEventOf,
  sameIssue,
  unwrap,
  warningTitle,
} from '../../src/frontend/view';

describe('view helpers', () => {
  it('unwraps resolver replies and turns refusals into errors', () => {
    expect(unwrap({ ok: true, data: 5 })).toBe(5);
    expect(() => unwrap({ ok: false, error: 'No.' })).toThrow('No.');
    expect(() => unwrap(undefined)).toThrow('did not answer');
  });

  it('reads realtime events sent as objects or JSON strings', () => {
    const event = { issueId: '10001', findingId: 'u:1' };
    expect(liveEventOf(event)).toEqual(event);
    expect(liveEventOf(JSON.stringify(event))).toEqual(event);
    expect(liveEventOf('not json')).toBeNull();
    expect(liveEventOf({ issueId: 10001 })).toBeNull();
  });

  it('matches issue IDs given as numbers or strings', () => {
    expect(sameIssue(10001, '10001')).toBe(true);
    expect(sameIssue(undefined, 'undefined')).toBe(false);
  });

  it('offers exactly the dismiss reasons the back end accepts', () => {
    expect(DISMISS_OPTIONS.map((o) => o.value)).toEqual([...DISMISS_REASONS]);
  });

  it('words labels for people', () => {
    expect(warningTitle('Maria')).toBe("Maria won't see this: it's an internal note");
    expect(authorLabel('automation')).toBe('Written by an automation rule');
    expect(authorLabel('human')).toBeNull();
    expect(ageText(0)).toBe('today');
    expect(ageText(1)).toBe('1 day');
    expect(ageText(12)).toBe('12 days');
  });
});
```

Replace `apps/forge/test/manifest.test.ts` with this version, which adds the resources test:

`apps/forge/test/manifest.test.ts`:
```ts
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { QUEUES } from '../src/keys';

interface Manifest {
  app: { id: string; runtime: { name: string } };
  permissions: { scopes: string[]; external?: unknown };
  modules: Record<string, { key: string; function?: string; handler?: string; queue?: string }[]>;
  resources: { key: string; path: string }[];
  remotes?: unknown;
  endpoint?: unknown;
  services?: unknown;
}

const manifest = parse(
  readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n'),
) as Manifest;

describe('manifest', () => {
  it('keeps Runs on Atlassian: no egress, no remote, no web trigger, no container', () => {
    expect(manifest.permissions.external).toBeUndefined();
    expect(manifest.remotes).toBeUndefined();
    expect(manifest.endpoint).toBeUndefined();
    expect(manifest.services).toBeUndefined();
    expect(Object.keys(manifest.modules).filter((k) => k.startsWith('webtrigger'))).toEqual([]);
    expect(Object.keys(manifest.modules)).not.toContain('containers');
  });

  it('asks for the minimum scopes', () => {
    expect(manifest.permissions.scopes).toEqual([
      'read:jira-work',
      'write:jira-work',
      'read:servicedesk-request',
      'write:servicedesk-request',
      'storage:app',
    ]);
  });

  it('points every module function at a declared function and the queue at QUEUES', () => {
    const functions = new Set((manifest.modules.function ?? []).map((f) => f.key));
    const used = Object.entries(manifest.modules)
      .filter(([name]) => name !== 'function')
      .flatMap(([, list]) =>
        list.flatMap((m) => {
          const resolver = (m as { resolver?: { function: string } }).resolver?.function;
          return [m.function, resolver].filter((f): f is string => typeof f === 'string');
        }),
      );
    expect(used.filter((f) => !functions.has(f))).toEqual([]);
    expect(manifest.modules.consumer?.[0]?.queue).toBe(QUEUES.confirm);
  });

  it('serves every resource from a path that exists', () => {
    for (const resource of manifest.resources) {
      expect(existsSync(new URL(`../${resource.path}`, import.meta.url)), resource.path).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run apps/forge/test/frontend apps/forge/test/manifest.test.ts`
Expected: FAIL, `Cannot find module '../../src/frontend/view'`, and `serves every resource from a path that exists` fails on `src/frontend/panel.tsx`.

- [ ] **Step 3: Write the view helpers and the three screens**

`apps/forge/src/frontend/view.ts`:
```ts
import type { AuthorKind, Expectation } from '@earshot/engine';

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

/** Realtime payloads arrive as an object or as a JSON string. */
export function liveEventOf(payload: unknown): { issueId: string; findingId: string } | null {
  let value = payload;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const v = value as { issueId?: unknown; findingId?: unknown } | null;
  return v && typeof v.issueId === 'string' && typeof v.findingId === 'string'
    ? { issueId: v.issueId, findingId: v.findingId }
    : null;
}

/** Issue IDs in the Forge context may be numbers or strings. */
export const sameIssue = (a: unknown, b: unknown) => a !== undefined && String(a) === String(b);
```

`apps/forge/src/frontend/panel.tsx`:
```tsx
import { invoke, realtime } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  ButtonGroup,
  DynamicTable,
  EmptyState,
  Form,
  Heading,
  Inline,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  RadioGroup,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  useForm,
  useProductContext,
} from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';
import { REALTIME_CHANNEL } from '../keys';
import type { FindingView, PanelState } from '../services/panel';
import {
  authorLabel,
  DISMISS_OPTIONS,
  EXPECTATION_LOZENGE,
  liveEventOf,
  sameIssue,
  unwrap,
  warningTitle,
} from './view';

const POLL_MS = 30_000;

type Ready = Extract<PanelState, { kind: 'ready' }>;

function ReplyForm(props: {
  draft: string;
  removed: { kind: string; text: string }[];
  busy: boolean;
  onPost: (text: string) => void;
  onCancel: () => void;
}) {
  // Uncontrolled: a controlled UI Kit field loses keystrokes through the bridge.
  const { handleSubmit, register } = useForm({ defaultValues: { reply: props.draft } });
  return (
    <Form onSubmit={handleSubmit((values: { reply: string }) => props.onPost(values.reply))}>
      <ModalBody>
        <Stack space="space.150">
          <Text>Edit the reply, then post it. The internal note stays as it is.</Text>
          <TextArea {...register('reply')} resize="vertical" minimumRows={8} />
          {props.removed.length > 0 ? (
            <Text>Left out for the customer: {props.removed.map((r) => r.text).join(' · ')}</Text>
          ) : null}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <ButtonGroup>
          <Button appearance="subtle" onClick={props.onCancel}>
            Cancel
          </Button>
          <Button appearance="primary" type="submit" isDisabled={props.busy}>
            Post as reply to customer
          </Button>
        </ButtonGroup>
      </ModalFooter>
    </Form>
  );
}

function Warning(props: {
  finding: FindingView;
  firstName: string;
  onReply: () => void;
  onDismiss: () => void;
}) {
  const { finding } = props;
  const author = authorLabel(finding.authorKind);
  return (
    <SectionMessage appearance="warning" title={warningTitle(props.firstName)}>
      <Stack space="space.100">
        <Text>“{finding.evidence}”</Text>
        {finding.reasons.map((r) => (
          <Text key={r.code}>· {r.text}</Text>
        ))}
        <Inline space="space.100">
          {author ? <Lozenge appearance="new">{author}</Lozenge> : null}
          {finding.mode === 'rules-only' ? (
            <Lozenge appearance="moved">Checked by rules only</Lozenge>
          ) : null}
        </Inline>
        <ButtonGroup>
          <Button appearance="primary" onClick={props.onReply}>
            Post as reply to customer
          </Button>
          <Button appearance="subtle" onClick={props.onDismiss}>
            Not for the customer
          </Button>
        </ButtonGroup>
      </Stack>
    </SectionMessage>
  );
}

function Timeline({ state }: { state: Ready }) {
  const rows = [...state.timeline.entries].reverse().map((entry) => {
    const lozenge = EXPECTATION_LOZENGE[entry.expectation.label];
    return {
      key: entry.id,
      cells: [
        { key: 'when', content: entry.at.slice(0, 16).replace('T', ' ') },
        {
          key: 'what',
          content: (
            <Stack space="space.050">
              <Text>{entry.title}</Text>
              {entry.quote ? <Text>“{entry.quote}”</Text> : null}
            </Stack>
          ),
        },
        {
          key: 'email',
          content: (
            <Stack space="space.050">
              <Lozenge appearance={lozenge.tone}>{lozenge.text}</Lozenge>
              <Text>{entry.expectation.text}</Text>
            </Stack>
          ),
        },
      ],
    };
  });
  return (
    <Stack space="space.100">
      <DynamicTable
        head={{
          cells: [
            { key: 'when', content: 'When (UTC)' },
            { key: 'what', content: 'What happened' },
            { key: 'email', content: 'Email to the customer' },
          ],
        }}
        rows={rows}
        emptyView={<Text>Nothing has happened on this request yet.</Text>}
      />
      {state.timeline.omitted > 0 ? (
        <Text>{state.timeline.omitted} older events are not shown.</Text>
      ) : null}
      <Text>{state.timeline.footer}</Text>
    </Stack>
  );
}

function App() {
  const context = useProductContext();
  const issueId = (context?.extension as { issue?: { id?: unknown } } | undefined)?.issue?.id;
  const [state, setState] = useState<PanelState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replying, setReplying] = useState<{
    finding: FindingView;
    draft: string | null;
    removed: { kind: string; text: string }[];
  } | null>(null);
  const [dismissing, setDismissing] = useState<FindingView | null>(null);
  const [reason, setReason] = useState<string>('to_colleague');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(unwrap<PanelState>(await invoke('getPanel')));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    let subscription: { unsubscribe: () => void } | null = null;
    void realtime
      .subscribeGlobal(REALTIME_CHANNEL, (payload: unknown) => {
        const event = liveEventOf(payload);
        if (event && sameIssue(issueId, event.issueId)) void load();
      })
      .then((s) => {
        subscription = s as { unsubscribe: () => void };
      })
      .catch(() => undefined);
    return () => {
      clearInterval(timer);
      subscription?.unsubscribe();
    };
  }, [load, issueId]);

  const openReply = async (finding: FindingView) => {
    setReplying({ finding, draft: null, removed: [] });
    try {
      const preview = unwrap<{ text: string; removed: { kind: string; text: string }[] }>(
        await invoke('preview', { findingId: finding.id }),
      );
      setReplying({ finding, draft: preview.text, removed: preview.removed });
    } catch (e) {
      setReplying(null);
      setError((e as Error).message);
    }
  };

  const post = async (text: string) => {
    if (!replying) return;
    setBusy(true);
    try {
      const result = unwrap<{ already: boolean }>(
        await invoke('repost', { findingId: replying.finding.id, text }),
      );
      setNotice(
        result.already ? 'This reply was already posted.' : 'Reply posted to the customer.',
      );
      setReplying(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async (finding: FindingView, why: string) => {
    setBusy(true);
    try {
      unwrap(await invoke('dismiss', { findingId: finding.id, reason: why }));
      setDismissing(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!state && !error) return <Spinner label="Loading Earshot" />;
  if (state?.kind === 'not-a-request') {
    return (
      <EmptyState
        header="Not a service request"
        description="Earshot checks requests in Jira Service Management projects."
      />
    );
  }

  return (
    <Stack space="space.200">
      {error ? <SectionMessage appearance="error">{error}</SectionMessage> : null}
      {notice ? <SectionMessage appearance="success">{notice}</SectionMessage> : null}
      {state?.kind === 'ready' ? (
        <Tabs id="earshot-tabs">
          <TabList>
            <Tab>Warnings ({state.unseen.length + (state.silent ? 1 : 0)})</Tab>
            <Tab>Customer's view</Tab>
          </TabList>
          <TabPanel>
            <Stack space="space.200">
              {state.unseen.map((finding) => (
                <Warning
                  key={finding.id}
                  finding={finding}
                  firstName={state.reporterFirstName}
                  onReply={() => void openReply(finding)}
                  onDismiss={() => {
                    setReason('to_colleague');
                    setDismissing(finding);
                  }}
                />
              ))}
              {state.silent ? (
                <SectionMessage appearance="information" title="Busy inside, silent outside">
                  <Stack space="space.100">
                    <Text>{state.silent.evidence}</Text>
                    <Button
                      appearance="subtle"
                      isDisabled={busy}
                      onClick={() => state.silent && void dismiss(state.silent, 'other')}
                    >
                      Not silent
                    </Button>
                  </Stack>
                </SectionMessage>
              ) : null}
              {state.unseen.length === 0 && !state.silent ? (
                <Text>No warnings. Every reply on this request reached the customer.</Text>
              ) : null}
              <Button appearance="subtle" onClick={() => void load()}>
                Refresh
              </Button>
            </Stack>
          </TabPanel>
          <TabPanel>
            <Stack space="space.100">
              <Heading size="small">What the customer saw and was told</Heading>
              <Timeline state={state} />
            </Stack>
          </TabPanel>
        </Tabs>
      ) : null}
      <ModalTransition>
        {replying ? (
          <Modal onClose={() => setReplying(null)}>
            <ModalHeader>
              <ModalTitle>Reply to the customer</ModalTitle>
            </ModalHeader>
            {replying.draft === null ? (
              <ModalBody>
                <Spinner label="Preparing the reply" />
              </ModalBody>
            ) : (
              <ReplyForm
                draft={replying.draft}
                removed={replying.removed}
                busy={busy}
                onPost={(text) => void post(text)}
                onCancel={() => setReplying(null)}
              />
            )}
          </Modal>
        ) : null}
        {dismissing ? (
          <Modal onClose={() => setDismissing(null)}>
            <ModalHeader>
              <ModalTitle>Why is this not for the customer?</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <RadioGroup
                name="reason"
                options={DISMISS_OPTIONS.map((o) => ({ ...o }))}
                value={reason}
                onChange={(e) => setReason(String(e.target.value ?? 'other'))}
              />
            </ModalBody>
            <ModalFooter>
              <ButtonGroup>
                <Button appearance="subtle" onClick={() => setDismissing(null)}>
                  Cancel
                </Button>
                <Button
                  appearance="primary"
                  isDisabled={busy}
                  onClick={() => void dismiss(dismissing, reason)}
                >
                  Not for the customer
                </Button>
              </ButtonGroup>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

`apps/forge/src/frontend/queue.tsx`:
```tsx
import { invoke, router } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  DynamicTable,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';
import type { BlindSpotRow, BlindSpots } from '../services/blindspots';
import { ageText, authorLabel, unwrap, WINDOW_OPTIONS } from './view';

function Rows(props: { rows: BlindSpotRow[]; silent: boolean }) {
  const rows = props.rows.map((row) => {
    const author = authorLabel(row.authorKind);
    return {
      key: row.id,
      cells: [
        {
          key: 'request',
          content: (
            <Stack space="space.050">
              <Button
                appearance="subtle"
                onClick={() => void router.open(`/browse/${row.issueKey}`)}
              >
                {row.issueKey}
              </Button>
              <Text>{row.summary}</Text>
            </Stack>
          ),
        },
        {
          key: 'why',
          content: (
            <Stack space="space.050">
              <Text>{props.silent ? row.evidence : `“${row.evidence}”`}</Text>
              <Inline space="space.100">
                {row.done ? <Lozenge appearance="removed">Resolved</Lozenge> : null}
                {author ? <Lozenge appearance="new">{author}</Lozenge> : null}
              </Inline>
            </Stack>
          ),
        },
        { key: 'age', content: ageText(row.ageDays) },
      ],
    };
  });
  return (
    <DynamicTable
      head={{
        cells: [
          { key: 'request', content: 'Request' },
          { key: 'why', content: props.silent ? 'What the customer is missing' : 'The note' },
          { key: 'age', content: props.silent ? 'Waiting' : 'Age' },
        ],
      }}
      rows={rows}
      emptyView={<Text>Nothing here. Customers can see every reply.</Text>}
    />
  );
}

function App() {
  const [days, setDays] = useState('30');
  const [data, setData] = useState<BlindSpots | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (window: string) => {
    try {
      setData(unwrap<BlindSpots>(await invoke('list', { days: Number(window) })));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load(days);
  }, [load, days]);

  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="center">
        <Heading size="medium">Customer blind spots</Heading>
        <Select
          inputId="earshot-window"
          options={WINDOW_OPTIONS.map((o) => ({ ...o }))}
          defaultValue={WINDOW_OPTIONS[1]}
          onChange={(option: { value: string } | null) => setDays(option?.value ?? '30')}
        />
      </Inline>
      {error ? <SectionMessage appearance="error">{error}</SectionMessage> : null}
      {!data && !error ? <Spinner label="Loading blind spots" /> : null}
      {data ? (
        <Stack space="space.300">
          <Stack space="space.100">
            <Heading size="small">Replies the customer never saw ({data.unseen.length})</Heading>
            <Rows rows={data.unseen} silent={false} />
          </Stack>
          <Stack space="space.100">
            <Heading size="small">Busy inside, silent outside ({data.silent.length})</Heading>
            <Rows rows={data.silent} silent />
          </Stack>
        </Stack>
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

`apps/forge/src/frontend/admin.tsx`:
```tsx
import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  Form,
  Heading,
  Label,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  Toggle,
  useForm,
} from '@forge/react';
import React, { useCallback, useEffect, useState } from 'react';
import type { GlobalSettings, ProjectSettings } from '../domain/settings';
import type { AdminState } from '../services/admin';
import { unwrap } from './view';

type NotificationKey = keyof ProjectSettings['notifications'];

/** Mirrors Project settings > Customer notifications, in the same order. */
const NOTIFICATION_ROWS: { key: NotificationKey; label: string }[] = [
  { key: 'requestCreated', label: 'Request created' },
  { key: 'publicCommentAdded', label: 'Public comment added' },
  { key: 'customerVisibleStatusChanged', label: 'Customer-visible status changed' },
  { key: 'requestResolved', label: 'Request resolved' },
  { key: 'requestReopened', label: 'Request reopened' },
  { key: 'participantAdded', label: 'Participant added' },
  { key: 'organizationAdded', label: 'Organization added' },
];

function ProjectForm(props: {
  projectKey: string;
  settings: ProjectSettings;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [notifications, setNotifications] = useState(props.settings.notifications);
  const { handleSubmit, register, getFieldId } = useForm({
    defaultValues: {
      minWorkingDays: String(props.settings.silent.minWorkingDays),
      minInternalEvents: String(props.settings.silent.minInternalEvents),
    },
  });
  const save = async (values: { minWorkingDays: string; minInternalEvents: string }) => {
    try {
      unwrap(
        await invoke('saveProjectSettings', {
          projectKey: props.projectKey,
          settings: {
            notifications,
            silent: {
              minWorkingDays: Number(values.minWorkingDays),
              minInternalEvents: Number(values.minInternalEvents),
            },
          },
        }),
      );
      props.onSaved(`Saved the settings for ${props.projectKey}.`);
    } catch (e) {
      props.onError((e as Error).message);
    }
  };
  return (
    <Form onSubmit={handleSubmit(save)}>
      <Stack space="space.150">
        <Text>
          Copy what is switched on in this project's Customer notifications settings. Earshot cannot
          read them, so the customer's view uses these.
        </Text>
        {NOTIFICATION_ROWS.map((row) => (
          <Stack key={row.key} space="space.050">
            <Label labelFor={`n-${row.key}`}>{row.label}</Label>
            <Toggle
              id={`n-${row.key}`}
              isChecked={notifications[row.key] === true}
              onChange={() =>
                setNotifications({ ...notifications, [row.key]: notifications[row.key] !== true })
              }
            />
          </Stack>
        ))}
        <Label labelFor={getFieldId('minWorkingDays')}>
          Silent outside after this many working days (1 to 30)
        </Label>
        <Textfield type="number" {...register('minWorkingDays')} />
        <Label labelFor={getFieldId('minInternalEvents')}>
          ...and at least this many internal notes or status changes (1 to 50)
        </Label>
        <Textfield type="number" {...register('minInternalEvents')} />
        <Button appearance="primary" type="submit">
          Save project settings
        </Button>
      </Stack>
    </Form>
  );
}

function GlobalForm(props: {
  global: GlobalSettings;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [llmEnabled, setLlmEnabled] = useState(props.global.llmEnabled);
  const { handleSubmit, register, getFieldId } = useForm({
    defaultValues: { dailyCap: String(props.global.dailyCap) },
  });
  const save = async (values: { dailyCap: string }) => {
    try {
      unwrap(
        await invoke('saveGlobalSettings', {
          settings: { llmEnabled, dailyCap: Number(values.dailyCap) },
        }),
      );
      props.onSaved('Saved the language model settings.');
    } catch (e) {
      props.onError((e as Error).message);
    }
  };
  return (
    <Form onSubmit={handleSubmit(save)}>
      <Stack space="space.150">
        <Label labelFor="llmEnabled">Ask Claude about notes the rules are unsure of</Label>
        <Toggle
          id="llmEnabled"
          isChecked={llmEnabled}
          onChange={() => setLlmEnabled(!llmEnabled)}
        />
        <Label labelFor={getFieldId('dailyCap')}>
          Most language model calls per day (0 to 5000)
        </Label>
        <Textfield type="number" {...register('dailyCap')} />
        <Button appearance="primary" type="submit">
          Save
        </Button>
      </Stack>
    </Form>
  );
}

const WHY_TEXT = {
  off: 'the language model is switched off',
  cap: 'the daily cap was reached',
  error: 'the language model did not answer',
  invalid: 'the language model gave an unusable answer',
} as const;

function App() {
  const [state, setState] = useState<AdminState | null>(null);
  const [projectKey, setProjectKey] = useState<string | null>(null);
  const [project, setProject] = useState<ProjectSettings | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setState(unwrap<AdminState>(await invoke('getAdmin')));
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!projectKey) return;
    setProject(null);
    void invoke('getProjectSettings', { projectKey })
      .then((reply) => setProject(unwrap<ProjectSettings>(reply)))
      .catch((e: Error) => setMessage({ ok: false, text: e.message }));
  }, [projectKey]);

  const saved = (text: string) => {
    setMessage({ ok: true, text });
    void load();
  };
  const failed = (text: string) => setMessage({ ok: false, text });

  if (!state) return <Spinner label="Loading Earshot settings" />;
  const last = state.health.lastRulesOnly;
  return (
    <Stack space="space.200">
      <Heading size="medium">Earshot</Heading>
      {message ? (
        <SectionMessage appearance={message.ok ? 'success' : 'error'}>
          {message.text}
        </SectionMessage>
      ) : null}
      <Tabs id="earshot-admin-tabs">
        <TabList>
          <Tab>Projects</Tab>
          <Tab>Language model</Tab>
          <Tab>Health</Tab>
        </TabList>
        <TabPanel>
          <Stack space="space.200">
            <Select
              inputId="earshot-project"
              placeholder="Choose a service project"
              options={state.projects.map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }))}
              onChange={(option: { value: string } | null) => setProjectKey(option?.value ?? null)}
            />
            {projectKey && !project ? <Spinner label="Loading project settings" /> : null}
            {projectKey && project ? (
              <ProjectForm
                key={projectKey}
                projectKey={projectKey}
                settings={project}
                onSaved={saved}
                onError={failed}
              />
            ) : null}
          </Stack>
        </TabPanel>
        <TabPanel>
          <GlobalForm global={state.global} onSaved={saved} onError={failed} />
        </TabPanel>
        <TabPanel>
          <Stack space="space.100">
            <Text>
              Language model calls today ({state.health.day}): {state.health.llmCalls} of{' '}
              {state.global.dailyCap}
            </Text>
            <Text>
              {last
                ? `Last time Earshot worked on rules alone: ${last.at.slice(0, 16).replace('T', ' ')} UTC, because ${WHY_TEXT[last.why]}.`
                : 'Earshot has not had to work on rules alone.'}
            </Text>
          </Stack>
        </TabPanel>
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [ ] **Step 4: Run the tests, the whole check and the Forge linter**

Run: `npx vitest run apps/forge/test/frontend apps/forge/test/manifest.test.ts`
Expected: PASS (9 tests).

Run: `npm run check`
Expected: lint and build clean, 183 tests pass (68 engine, 115 app).

Run (in `apps/forge`): `npx forge lint`
Expected: 0 errors and 0 warnings. One "approval" line about a major version upgrade because of the scope change is expected (the Plan 1 probe used fewer scopes).

- [ ] **Step 5: Commit**

```bash
git add apps/forge/src/frontend apps/forge/test/frontend apps/forge/test/manifest.test.ts
git commit -m "feat(forge): issue panel, blind spots page and admin page in UI Kit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Development deploy and live checks

**Files:**
- Create (proof): `docs/superpowers/plans/2026-12-13-plan-2-evidence/` with `p2-whoami.txt`, `p2-deploy.txt`, `p2-hero.txt`, `p2-repost.txt`, `p2-comment-events.txt`, `p2-customer-view.txt`, `p2-jql.txt`, `p2-pages.txt`, `p2-llm.txt`, `p2-organizations.txt`, `p2-decisions.md`
- Modify: `README.md` (status and measured lines)
- Modify only if Step 9 finds a different format: `apps/forge/src/domain/jsm-map.ts`, `apps/forge/test/domain/jsm-map.test.ts`

**Interfaces:**
- Consumes: the whole app (Tasks 1 to 10); `scripts/proof.sh`, `scripts/save-proof.sh`; the development site from the handoff note.
- Produces for Plan 3: `p2-decisions.md`, answering each live question below with its effect, and the measured hero latency.

Set up the shell once (repository root):
```bash
export PROOF_DIR="$PWD/docs/superpowers/plans/2026-12-13-plan-2-evidence"
export SITE=<the development site, from the main repository's .claude/handoff/TAKEOVER.md>
node --version   # 24.22 or newer for the Forge CLI
```
`SCRATCH` is any folder outside the repository (for example the session scratchpad). Browser steps run in Chrome, signed in as the development site's agent account. The test request is the sample HR project's request used by the Plan 1 spike, HR-67 (`KEY=HR-67`); `<First>` below is its reporter's first name as Jira shows it. Before saving any browser text, replace people's names with their role (`<reporter>`, `<agent>`); `save-proof.sh` masks hostnames, account IDs and email addresses.

- [ ] **Step 1: Preflight**

Run: `npm run check`
Expected: 183 tests pass, lint and build clean.

Run: `bash scripts/proof.sh p2-whoami forge whoami`
Expected: `Logged in as <name> (<email>)`. If the CLI is not logged in, stop and ask the user to run `forge login` in a terminal; never type credentials.

- [ ] **Step 2: Deploy to development and upgrade the installation**

```bash
npm run build
PROOF_CWD=apps/forge bash scripts/proof.sh p2-deploy forge deploy -e development --non-interactive
PROOF_CWD=apps/forge bash scripts/proof.sh p2-deploy forge install --upgrade --site "$SITE" --product jira -e development --confirm-scopes --non-interactive
```
Expected: the deploy succeeds; the upgrade lists the five scopes and succeeds. The Plan 1 probe ran under this app ID, so this replaces it on the development site.

- [ ] **Step 3: Hero flow and its latency (spec §4 goal 3: median at most 15 seconds)**

On `KEY`, post these five internal notes one at a time with **Add internal note**, about 30 seconds apart, with the Earshot panel open (Apps → Earshot):
1. `Hi <First>, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.`
2. `Hi <First>, the replacement laptop is ready at the front desk. Could you please collect it today and let me know if anything is missing? Thanks.`
3. `Hello <First>, we have updated your access. Please sign out and back in, and let us know if you still see the error. Kind regards.`
4. `Hi <First>, your leave request is approved. Could you please check the calendar and tell us if the dates look right? Thanks for waiting.`
5. `Hi <First>, I have fixed the payslip address. Please confirm you can see the new address and let me know if anything else is wrong. Best regards.`

Then post the team note `Checked the logs, disk is failing. Ordering a replacement.` (expected: no warning).

For each note, note whether the warning appeared in the open panel without a reload. Then capture the times:
```bash
PROOF_CWD=apps/forge bash scripts/proof.sh p2-hero forge logs -e development --since 15m
```
In Chrome, open `https://$SITE/rest/api/3/issue/$KEY/comment?orderBy=-created&maxResults=6` and copy the reply's `id` and `created` values (only those two fields) into `$SCRATCH/hero.txt`, followed by a table: note number, comment `created`, log time of the `comment` line with `"result":"finding"` for that note, latency in seconds, warning shown without reload (yes or no); and the median of the five latencies.
```bash
bash scripts/save-proof.sh p2-hero "Hero flow: comment created vs finding saved, five notes" < "$SCRATCH/hero.txt"
```
Expected: five findings and no finding for the team note; median latency at most 15 seconds. A note that raises no warning is recorded as a miss with its log line; do not change the note text to make it pass.

- [ ] **Step 4: Post as reply and Not for the customer**

On warning 1, press **Post as reply to customer**. Check the draft has no internal link or team line, edit one word, and post. Expected: a success message, the warning gone, and on the customer portal (or in the activity, as a public comment) a new comment by the agent.

On warning 2, press **Post as reply to customer** twice quickly, then post. Expected: one new public comment only.

On warning 3, press **Not for the customer**, choose **Written to a colleague**, confirm. Expected: the warning is gone.

Capture: open `https://$SITE/rest/api/3/issue/$KEY/comment?orderBy=-created&maxResults=4`, keep only `id`, `created`, `jsdPublic` and `author.accountType` of each comment in `$SCRATCH/repost.txt`, add one line per action with what the panel showed, then:
```bash
bash scripts/save-proof.sh p2-repost "Post as reply (twice pressed) and Not for the customer" < "$SCRATCH/repost.txt"
```
Expected: exactly two new comments with `jsdPublic: true`, authored by the agent (`atlassian`).

- [ ] **Step 5: Edited, made public and deleted notes (decision 6)**

On note 4: edit its text (add a word) and save; wait 30 seconds. On note 5: use **Share with customer** (or edit it and change it to a reply to the customer); wait 30 seconds. Delete the team note; wait 30 seconds. Then:
```bash
PROOF_CWD=apps/forge bash scripts/proof.sh p2-comment-events forge logs -e development --since 10m
```
Reload the panel. Write `$SCRATCH/events.txt`: which trigger lines appeared for the edit, the change to public and the delete; whether warning 5 disappeared before the reload (a trigger fired) or only after it (panel catch-up); whether warning 4 is still shown (it should be: the note is still internal). Save it:
```bash
bash scripts/save-proof.sh p2-comment-events "Which events fire for edit, change to public and delete" < "$SCRATCH/events.txt"
```
Expected: the delete logs `comment deleted`; warning 5 is gone at the latest after the reload.

- [ ] **Step 6: Customer's view and the JQL property**

Open the panel's **Customer's view** tab. Copy the table text and the footer into `$SCRATCH/view.txt` (names replaced by roles). Expected: the internal notes say "No email: internal note"; the two posted replies say "Expected: email to … (reporter)"; the note changed to public says "Unknown: …"; the footer reads `Earshot can't see unsubscribes or delivery.`
```bash
bash scripts/save-proof.sh p2-customer-view "Customer's view tab on the test request" < "$SCRATCH/view.txt"
```
In Chrome open `https://$SITE/rest/api/3/search/jql?jql=issue.property%5Bearshot%5D.unseen%20%3D%20%22true%22&fields=key` and save the reply:
```bash
bash scripts/save-proof.sh p2-jql "JQL: issue.property[earshot].unseen = \"true\"" < "$SCRATCH/jql.txt"
```
Expected: the reply lists `KEY` while warning 4 is open.

- [ ] **Step 7: Blind spots page and admin page**

Open the HR project → Queues → **Customer blind spots**. Copy the two tables for the 30-day window into `$SCRATCH/pages.txt`. Expected: `KEY` under "Replies the customer never saw" with note 4's quote.

Open Jira settings → Apps → **Earshot**. On Projects choose HR, keep the defaults and **Save project settings**. On Health copy the two lines. Add both to `$SCRATCH/pages.txt`, then:
```bash
bash scripts/save-proof.sh p2-pages "Customer blind spots page and admin page" < "$SCRATCH/pages.txt"
```
Expected: the save message `Saved the settings for HR.`; Health shows calls today against `200`.

- [ ] **Step 8: Language model path**

On `KEY`, post the internal note `Hi <First>, your laptop is ready.` (a borderline note: 40 points). Wait one minute, then:
```bash
PROOF_CWD=apps/forge bash scripts/proof.sh p2-llm forge logs -e development --since 5m
```
Reload the admin page's Health tab and add its lines to the proof:
```bash
bash scripts/save-proof.sh p2-llm "Health tab after one borderline note" < "$SCRATCH/health.txt"
```
Expected: a `comment` line with `"result":"queued"`, then a `confirm` line with `finding` or `dropped`; Health shows one more call today. If the log shows `language model call failed`, Health names the reason and the note stays rules-only: record it, it is a valid outcome.

- [ ] **Step 9: Organizations changelog format (decision 12)**

If the HR project has an organization: add it to `KEY` (Organizations field), then open `https://$SITE/rest/api/3/issue/$KEY/changelog?maxResults=100`, copy the `Organizations` item (`field`, `from`, `to`, `fromString`, `toString`) into `$SCRATCH/orgs.txt`, remove the organization again, and save:
```bash
bash scripts/save-proof.sh p2-organizations "Changelog item for adding an organization" < "$SCRATCH/orgs.txt"
```
If `to` holds digit IDs and `toString` the names separated by ", ", the mapping stands. If not, add a test to `apps/forge/test/domain/jsm-map.test.ts` with the real item (names replaced by `Acme Ltd`), watch it fail, change the `Organizations` branch of `historyEvents` in `jsm-map.ts` until it passes, and run `npm run check`. If the project has no organization, write "not checked: no organization on the development site" in the proof instead.

- [ ] **Step 10: Write the decisions file**

`docs/superpowers/plans/2026-12-13-plan-2-evidence/p2-decisions.md`, filled from Steps 3 to 9:
```markdown
# P2. Development deploy: live answers and their effect

| # | Question | Answer | Proof | Effect on Plan 3 |
|---|---|---|---|---|
| 1 | Median time from internal note to saved finding (goal: at most 15 s) | <median> s over 5 notes; warnings shown without reload: <n>/5 | p2-hero.txt | |
| 2 | Post as reply creates one public comment by the agent, also when pressed twice | <yes or no> | p2-repost.txt | |
| 3 | Does editing a note fire `avi:jira:commented:issue`? Does changing it to public fire any trigger? Does deleting fire `avi:jira:deleted:comment`? | <answers> | p2-comment-events.txt | |
| 4 | Customer's view labels and footer as specified | <yes or what differs> | p2-customer-view.txt | |
| 5 | `issue.property[earshot].unseen = "true"` finds the request | <yes or no> | p2-jql.txt | |
| 6 | Blind spots page and admin page work for the HR project | <yes or what failed> | p2-pages.txt | |
| 7 | Borderline note reaches the language model and Health counts the call | <outcome> | p2-llm.txt | |
| 8 | Organizations changelog format | <format, or not checked> | p2-organizations.txt | |

Test comments left on HR-67: <list of comment IDs>.
```
Replace every `<…>` with the real answer, and fill the last column (for example "none" or "Plan 3 adds X").

- [ ] **Step 11: README**

In `README.md`, change the status line to:
```markdown
Status: in development for Atlassian Codegeist 2026; the Forge app runs on the development environment. Design: [docs/superpowers/specs/2026-12-13-earshot-design.md](docs/superpowers/specs/2026-12-13-earshot-design.md).
```
In the Develop section, after the `packages/engine` sentence, add:
```markdown
`apps/forge` is the Forge app (manifest, triggers, resolvers, UI Kit screens). Deploy with `npm run build`, then `forge deploy` from `apps/forge`.
```
Under Measured, add a second paragraph:
```markdown
Note to warning on the development site (5 notes, `docs/superpowers/plans/2026-12-13-plan-2-evidence/p2-hero.txt`): median <median> s.
```
with the real median. Then run `npm run format && npm run check`.
Expected: 183 tests (or more, if Step 9 added one) pass; lint and build clean.

- [ ] **Step 12: Privacy check and commit**

Run: `grep -rniE "atlassian\.net|@[a-z0-9.-]+\.(com|net|io)" docs/superpowers/plans/2026-12-13-plan-2-evidence README.md | grep -viE "example\.com|<demo-site>|<email>" || echo clean`
Expected: `clean` (fix any hit by hand and run it again).

```bash
git add docs/superpowers/plans/2026-12-13-plan-2-evidence README.md apps/forge
git commit -m "docs(forge): development deploy and live checks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After Plan 2

- Update the handoff status line (main repository `.claude/handoff/TAKEOVER.md`, newest STATUS first) and the memory status line: Plan 2 done, its commits, the hero median, the answers in `p2-decisions.md`.
- Write Plan 3 (agent, actions and skill; demo setup and removal; `eval/dev2` and `eval/blind`; `JUDGES.md`; production) from the spec, `s0-decisions.md` and `p2-decisions.md`.
