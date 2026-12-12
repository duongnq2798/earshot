# Earshot: design spec

**Date:** 13 December 2026. **Status:** draft for the builder's review.
**Contest:** Atlassian Codegeist 2026, second submission of the same entrant. Category **Apps for Business Teams**; bonus prize **Best Agents**.
**Deadline:** 22 December 2026, 12:00 pm Pacific Time (23 December, 03:00 ICT). Judging runs from 5 January to 3 February 2027.

## 1. Summary

Earshot is a Forge app for Jira Service Management (JSM) that shows a support team what their customer actually saw and was told, and catches the replies that never reached the customer.

Positioning line: *"A second pair of ears for everyone who talks to your customers, people and agents alike."*

Three things it does:

1. **Catches misdirected replies.** Seconds after an internal note that reads like a reply to the customer ("Hi Dana, the export is fixed, please try again") is posted, the request shows a warning with the reason and a one-click, previewed "Post as reply to customer".
2. **Flags "busy inside, silent outside".** Open requests where the team has been active internally but the customer has received no visible update for N working days.
3. **Replays the request through the customer's eyes.** A timeline of what the customer could see (public comments, the status names they saw, the fields on their request), with the notification JSM was *expected* to send for each event, or the reason it would not.

A Rovo agent, reusable actions and a reusable skill let any agent (Atlassian's, the customer's own, or Earshot's) ask what a customer has been told before replying.

## 2. Problem and evidence

All vote counts were read from the jira.atlassian.com REST API on 12 to 13 December 2026.

- JSM's highest-voted open requests cluster on customer communication: JSDCLOUD-4328 view-only fields on the portal (1,726 votes, Under Consideration), JSDCLOUD-4698 outgoing email log (1,520, Gathering Interest, open since 2017), JSDCLOUD-4642 custom fields in customer notifications (1,304), JSDCLOUD-328 assignee on the portal (906), JSDCLOUD-4636 linked issues on the portal (861).
- The comment-type mistake is real and recent. Atlassian changed the default comment on JSM transition screens to "internal note" in 2025, then added a temporary toggle after pushback (community announcement "Changes to transition screen comment behaviour in Jira Service Management", update of 1 July 2025). JSDCLOUD-14319 asked for a configurable default (641 votes, Closed). Community threads describe tickets closed while the customer believed no update had been given.
- Changing an internal note to public does not notify the customer unless the "Public comment edited" customer notification is on (Atlassian KB "Customers not receiving email notification when changing internal comment to public comment").
- Automation rules can post private comments instead of public ones (Atlassian KB "Automation rule posts private comments instead of public comments"). In 2026 AI agents also write in JSM requests.
- Marketplace: the closest apps are small and fragmented (Notification Log for JSM: 3 installs; My Requests Extension for JSM: 1,500 installs for portal fields). No app found that detects misdirected internal notes.
- Codegeist 2026 competition: about 706 public GitHub repositories mention Codegeist 2026; none found in the JSM customer-communication cluster. Business Teams is roughly 5 to 6 times less crowded than Software Teams (keyword count, approximate).

Research notes (private, not in this repository): competition map, pain mining, platform scan, spike A, ChatGPT cross-check.

## 3. Users

- **Primary:** level 1 and level 2 support agents at a B2B software company that runs customer support on JSM.
- **Secondary:** the support team lead.
- **Configures:** the JSM project administrator.

The demo company is fictional: Fernhill Analytics, with customer organizations Kestrel Logistics, Harbor & Pine and Alder Health Partners.

## 4. Goals and success measures

1. A judge reaches the hero moment within 10 minutes of installing, following `JUDGES.md`.
2. Misdirected-reply detection: recall at least 90% and false alarms at most 15% on the dev sets, enforced in CI; blind-set numbers reported in the README as measured.
3. A warning appears on the request within 15 seconds of the internal note being posted (median on the development site, measured and saved as proof).
4. No egress, no remote: every deploy is eligible for Runs on Atlassian.
5. Forge LLM cost stays under a per-install daily cap; at the cap the app keeps working on rules alone.

## 5. Non-goals

- No claim that an email was delivered, opened or bounced. Earshot reports what JSM was **expected** to send.
- Earshot never edits or deletes an existing comment and never blocks an agent from posting.
- No workflow validator or Resolve gate.
- No customer-facing portal card in the contest build (future work; JSDCLOUD-4328/328/4636).
- No reverse check (a public reply that leaked internal information) in the contest build.
- No holiday calendars: working days skip Saturdays and Sundays only, and the UI says so.

## 6. User flows

### 6.1 Hero: misdirected reply (proactive)
1. An agent posts an internal note on a request: "Hi Dana, the export is fixed, please try again."
2. Within seconds the Earshot panel on the request shows: **"Dana won't see this: it's an internal note"**, the evidence quote, the reasons ("Starts with 'Hi Dana' (Dana is the reporter)", "Resolved 2 minutes later"), and the author kind (person, automation or agent).
3. **Post as reply to customer** opens an editable preview with internal-only parts removed (mentions of colleagues, internal links, lines such as "FYI team"). Posting creates a **new public comment authored by the agent**, so JSM sends its notification under its own rules. The original note is kept and the finding becomes "resent".
4. **Not for the customer** dismisses the warning with a required reason (to a colleague, a quote of the customer, other).

### 6.2 Replay: "I never heard back"
The **Customer's view** tab shows the request as the customer saw it: public comments, customer-visible status history, fields on their request, participants and organization sharing. Each event carries a label: "Expected: email to Dana (reporter), Lee (participant)", "No email: internal note", "No email: request not shared with Kestrel Logistics", or "Unknown: changing a note to public notifies only if 'Public comment edited' is on". A footer always reads: "Earshot can't see unsubscribes or delivery."

### 6.3 Team lead: Customer blind spots
A JSM queue page lists (a) open misdirected-reply findings for the last 7, 30 or 90 days, resolved requests first, and (b) "busy inside, silent outside" requests, each with its evidence and age.

### 6.4 Agent
The Rovo agent **Earshot** answers questions such as "What has Kestrel Logistics been told about the export bug this week?", "Which replies did customers never see?" and "Why didn't Dana get an email on FERN-42?", always with request keys and quotes, never claiming delivery and never judging agents.

### 6.5 Admin
Settings per project: the customer notification switches (defaults from JSM's documented defaults, to mirror the project's own settings), the silent-outside thresholds N and M, LLM on or off, the daily LLM cap. A Health tab shows today's LLM calls against the cap and why triage ran on rules alone. Buttons: **Set up the demo** and **Remove demo data**.

## 7. Architecture

### 7.1 Repository
A new public repository (MIT) and a new Forge app with its own app ID; no runtime code shared with the entrant's other submission.

- `packages/engine`: pure TypeScript, no Forge imports. Misdirected-note detector, silent-outside rule, expected-notification model, customer-timeline builder, preview sanitizer. Tested with vitest.
- `apps/forge`: manifest, resolvers, UI Kit front ends, triggers, consumers, scheduled trigger.
- `eval/`: `dev`, `dev2`, `blind` labelled note sets and the harness.
- Process tooling (proof capture with masking, CI) follows the entrant's existing conventions.

### 7.2 Forge modules
| Module | Purpose |
|---|---|
| `jira:issuePanel` (UI Kit) | Warning, Customer's view, Post as reply, Not for the customer. Display condition: JSM projects only. |
| `trigger` (comment created, updated, deleted; issue updated) | Detect internal notes; record customer-visible events; clear findings when a note is edited to public or deleted. |
| `consumer` + queue (`@forge/events`) | LLM confirmation of borderline notes; batch rescans for the blind-spots page. |
| `scheduledTrigger` (daily) | Recompute silent-outside flags. |
| `jiraServiceManagement:queuePage` | Customer blind spots. |
| `jira:adminPage` | Settings, Health, demo setup and removal. |
| `jira:entityProperty` | Indexed issue properties for JQL. |
| `rovo:agent`, `action`, `rovo:skill` | Earshot agent, reusable actions, reusable skill. |
| Forge SQL, KVS, Realtime, `@forge/llm` | Ledger and findings, settings, live panel updates, borderline confirmation (Claude Haiku). |

Install: Jira only (no Confluence), which also avoids the known `rovo:mcp` gateway issue for Jira + Confluence installs if MCP is ever added.
Scopes: the minimum for reading and writing Jira work and service desk requests, and app storage; the exact list is fixed in the plan.

### 7.3 Data flows
**Hero.** Comment created → trigger (app context) reads the comment and its visibility → engine scores it → score ≥ 60: finding; 30 to 59, or a non-English note: queue → consumer → LLM with exact-quote check → finding or drop → Realtime event → panel shows the warning. The entity property is updated.

**Repost.** The panel's resolver runs **as the agent** and calls `POST /rest/servicedeskapi/request/{key}/comment` with `public: true`. The finding moves to `resent` with the new comment ID; the button is disabled.

**Replay.** On panel open the resolver calls the service desk API as the viewer: the request (expanding participants, status, request type), comments (public and internal), status history, organizations; the engine builds the customer timeline and applies the expected-notification model.

### 7.4 Fixed rules
- No egress, no remote; a test fails the build if the manifest declares either.
- Every read for a list goes through JQL as the calling user first; a viewer who cannot see a request sees nothing from Earshot.
- Only the evidence quote is stored, never the full comment; findings older than 180 days are deleted.
- Account IDs are stored (`actor_account_id`, `acted_by`), so a later Marketplace listing needs personal data reporting; the contest build does not list the app.

## 8. Detection

### 8.1 Misdirected internal note
Input: plain text of the comment (from ADF), visibility, author and author kind (person, automation, agent, app), the request's reporter, participants and organization names, and the time to the next transition.

| Signal | Points |
|---|---|
| Opens with a greeting naming the reporter or a participant ("Hi Dana,") | +40 |
| Generic customer greeting ("Hi there", "Dear customer") | +25 |
| Second person in instructions or outcomes ("please try", "you can now", "let us know"), per kind | +15, max +30 |
| Courtesy closing or signature ("thanks for your patience", "kind regards") | +15 |
| Request resolved within 10 minutes after the note with no public comment in between | +20 |
| Mentions a colleague (@mention) | −30 |
| Greets another agent by name ("Hi Tom,") | −40 |
| Refers to internal systems (another project's issue key, "PR #", "escalate to L2") | −15 |
| Under 5 words | −20 |

Thresholds: ≥ 60 finding; 30 to 59 LLM; < 30 drop. Notes detected as non-English go to the LLM regardless of score.

LLM (Claude Haiku via Forge LLM): returns `customer | colleague | unsure` and an evidence quote that must be an exact substring of the note, otherwise the result is discarded. The note is treated as data, never as instructions. Results are cached by content hash and rules version. A daily per-install cap applies; on LLM error or at the cap, the rules result stands only if ≥ 60, and the panel shows "Rules only".

Every finding lists its reasons in plain words. Dismissal reasons are stored for the team lead and for tuning.

### 8.2 Busy inside, silent outside
For a request whose status category is not Done and where the customer is waiting (the last message is the customer's, or there is no public reply yet): flag when working days since the last customer-visible update ≥ N (default 3) and internal events in that span ≥ M (default 2). A customer-visible update is a public comment from the support side, or a status change the expected-notification model says the customer is told about. Computed on new events, on panel open, and daily.

### 8.3 Expected-notification model
- Encodes JSM's documented default customer notification rules per event (request created, public comment added, resolved, reopened, participant added, shared with an organization). The exact list and defaults are taken from Atlassian's "Customer notifications" documentation in the first plan task, with links.
- Eligible recipients: reporter, request participants, members of organizations the request is shared with.
- Never notified: internal notes; the customer's own comment.
- Unknown: a note changed to public (depends on "Public comment edited"); unsubscribes and delivery (not visible to apps).
- Admin switches per event mirror Project settings > Customer notifications.

## 9. Data

### 9.1 Forge SQL
| Table | Columns |
|---|---|
| `visible_event` | `id`, `issue_key`, `event_type` (created, comment_public, comment_internal, status_change, participant_added, org_shared, resolved, reopened), `actor_account_id`, `actor_kind`, `at`, `comment_id`, `customer_visible`, `expected_recipients` (JSON), `expected_reason` |
| `finding` | `id`, `issue_key`, `kind` (unseen_reply, silent_outside), `comment_id`, `score`, `verdict` (likely, possible), `mode` (hybrid, rules-only), `reasons` (JSON), `evidence_quote`, `author_kind`, `status` (open, resent, dismissed, cleared), `dismiss_reason`, `acted_by`, `acted_at`, `content_hash`, `created_at` |
| `llm_cache` | `content_hash`, `rules_version`, `result` (JSON), `created_at` |
| `usage` | `day`, `llm_calls` |

Writes are idempotent on `comment_id` (or `issue_key` + `kind` for silent-outside).

### 9.2 KVS
Per-project settings: notification switches, N, M, LLM on or off, daily cap.

### 9.3 Issue properties (indexed)
`earshot.unseen` (boolean), `earshot.silentOutside` (boolean), `earshot.openFindings` (number). Example: `issue.property[earshot].unseen = true` in a queue, filter or Automation rule.

## 10. Agent, actions, skill

### 10.1 Agent "Earshot"
Prompt rules: answer with request keys and quotes; say "expected", never "delivered"; do not judge agents; leave decisions to people.

### 10.2 Actions
All run with the asking user's permissions; lists go through JQL as that user.

| Action | Verb | Returns |
|---|---|---|
| `get-customer-view` (issueKey) | GET | Customer timeline with expected-notification labels |
| `explain-notification` (issueKey, commentId) | GET | Expected recipients, or the reason there are none |
| `list-unseen-replies` (projectKey, days) | GET | Open misdirected-reply findings |
| `list-silent-requests` (projectKey) | GET | Busy-inside, silent-outside requests |
| `what-was-customer-told` (organization or reporter, days, optional topic) | GET | Public comments that customer or organization received, grouped by request |
| `repost-as-reply` (issueKey, commentId, text) | CREATE, confirmed by Rovo | Posts the public reply as the user. **Stretch.** |

### 10.3 Skill
`customer-communication-check` (`rovo:skill`): "Before replying to a customer or summarising what they know, call `get-customer-view`." It declares its allowed actions; a test checks them against the manifest.

## 11. Error handling
| Case | Behaviour |
|---|---|
| Trigger late or missed | Jira is the source of truth; the panel recomputes on open; writes are idempotent. |
| Note edited to public, edited, deleted | Finding cleared; event recorded as "changed to public: Unknown notification". |
| Repost fails or double click | Clear error, no partial state; finding `resent` with the new comment ID; button disabled. |
| Viewer lacks permission | Nothing shown. |
| Experimental service desk endpoints change | Contract tests on fixtures; fall back to the Jira comment API and the `sd.public.comment` property. |
| LLM error, timeout or cap | Rules only, with the reason in Health. |
| Very long requests | Paged reads; timeline shows the latest 200 events with "Load more". |
| Realtime unavailable | Refresh button; the panel re-checks a few times after an action. |
| Non-JSM project | Panel hidden by display condition. |

## 12. Testing and evaluation
- Engine unit tests: each detector rule, table-driven notification model, timeline builder, preview sanitizer.
- `eval/dev` (about 60 notes, tunable), `eval/dev2` (about 40, written by a subagent that never saw the rules, from a style matrix: terse, long, non-English, notes to colleagues that use "you", automation text), `eval/blind` (about 40, locked by sha256, never tuned on, reported only). CI fails if dev or dev2 recall is below 90% or false alarms exceed 15%.
- Manifest tests: no egress or remote; minimal scopes; skill actions match the manifest.
- Live checks on the development site leave masked proof files in the repository.

### 12.1 Day-one spike (live, before main code)
1. Does `GET /rest/servicedeskapi/request/{key}/status` return the customer-facing status name?
2. Does the comment-created trigger payload carry the public or internal flag?
3. Can a trigger or consumer publish a Forge Realtime event the panel receives?
4. Are `jira:entityProperty` keys indexed for JQL as expected?
5. JSM's default customer notification rules, from the documentation, with links.
6. Can the app create a comment as a customer (for demo data)? If not, customer messages in the demo come from request descriptions created on the customer's behalf.

The outcome of each item is saved as proof; a "no" changes the plan, not the goals.

## 13. Demo data
- **Set up the demo** creates the service project "Fernhill Support" (FERN), three fictional customer organizations, about 8 customers with `@example.com` addresses, and about 60 requests, including 5 misdirected replies (one by automation, one non-English, one resolved right after the note), 3 silent-outside requests and about 10 hard negatives.
- Comment dates cannot be backdated, so demo requests carry a simulated-age property; the UI shows **"Demo data: ages are simulated"** wherever it applies. Real data never uses that property.
- **Remove demo data** deletes it after a second confirmation.

## 14. Judge path (about 10 minutes)
1. Install; open the admin page; **Set up the demo** (about 2 minutes).
2. FERN → **Queues → Customer blind spots**: 5 unseen replies and 3 silent requests.
3. Open one request: warning and reasons → **Post as reply** → the preview has removed the @mention → posted, warning cleared.
4. **Customer's view** tab: what the customer saw, with expected-notification labels.
5. Ask the Earshot agent in Rovo: "What has Kestrel Logistics been told this week?"
6. Live: post an internal note "Hi <reporter name>, …" and watch the warning appear.

`JUDGES.md` lists the numbers to expect at each step.

## 15. Schedule
| Day | Work |
|---|---|
| 13 Dec | Day-one spike; repository; engine skeleton |
| 14 Dec | Detector; notification model; `eval/dev` |
| 15 Dec | Triggers; SQL; panel (warning, timeline) |
| 16 Dec | Repost with preview; Realtime; issue properties |
| 17 Dec | Customer blind spots; silent-outside; scheduled trigger |
| 18 Dec | Agent; actions; skill; admin page; Health |
| 19 Dec | Demo setup and removal; `dev2`, `blind`; live checks |
| 20 Dec | Polish; `JUDGES.md`; production deploy; installation link |
| 21 Dec | Video |
| 22 Dec | Devpost submission; buffer |

Cut order if late: `repost-as-reply` action; `eval/dev2`; daily silent-outside recompute (keep on-open). Never cut: the hero moment, Customer's view, `JUDGES.md`.

## 16. Risks
| Risk | Level | Mitigation |
|---|---|---|
| The notification model differs from a site's real settings | Medium | Admin switches; every label says "expected"; footer on limits |
| Trigger latency spoils the live hero moment | Medium | Measure on day one; Realtime; the video shows measured timing |
| Experimental service desk endpoints | Low to medium | Contract tests; fallback to the Jira comment API |
| Judges' site has no JSM project | Low | Demo setup creates one |
| Similarity to the entrant's other JSM submission | Low | Different problem, users, data and code; new repository and app |
| Rovo write action unreliable | Medium | `repost-as-reply` is a stretch; the panel button is the main path |
| LLM cost during judging | Low | Rules first; cache; daily cap; rules-only fallback |
