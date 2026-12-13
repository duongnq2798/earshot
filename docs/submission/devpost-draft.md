# Devpost submission draft: Earshot (Codegeist 2026)

Working copy of the Devpost fields for the entrant's second Codegeist 2026 submission. Saved as a Devpost draft on 13 Dec 2026; what was saved is in [devpost-state.md](devpost-state.md). Devpost allows edits until the deadline, 22 Dec 2026, 12:00 pm Pacific Time. Every figure links to its proof in the repository; nothing here is rounded up. Fields marked **Needs** are not ready yet.

Proof links below are relative to https://github.com/duongnq2798/earshot/blob/main/.

## Basics

- **Project name:** Earshot
- **Category:** Apps for Business Teams
- **Bonus prize:** Best Agents (the Rovo agent Earshot, its 6 actions and its skill). Check the exact name on the Devpost form; it takes one bonus prize.
- **Elevator pitch (under 200 characters):** Catches the replies your Jira Service Management customers never saw: notes meant for them but posted as internal. Then replays each request through the customer's eyes.
- **Built with:** forge, jira-service-management, jira, rovo, forge-llm, forge-sql, forge-kvs, forge-realtime, ui-kit, typescript, react, node.js
- **Try it out:** the GitHub repository (public, MIT), https://github.com/duongnq2798/earshot, and https://github.com/duongnq2798/earshot#install, the README's Install section with the Forge installation link (production 2.2.0, shared with anyone). Devpost limits a link to 255 characters, so the full installation link goes in the Additional info field for it.
- **Video:** https://youtu.be/w3E0L8aTQ-4 (YouTube, Public, 3:23; Devpost accepts Public only). Saved in the draft's Demo video URL on 14 Dec 2026 and read back from the form.
- **Submitted:** 14 Dec 2026, about 01:20 ICT (13 Dec 18:20 UTC). The submission page reads "Earshot SUBMITTED 5/5 steps done" and "Project submitted!"; public page https://devpost.com/software/earshot-fat0x8 . Category Apps for Business Teams, bonus Best Agents - Rovo/Assignable agents. It stays editable until the deadline (22 Dec 12:00 PT).
- **Thumbnail and image gallery:** added after the submission at the user's request (14 Dec 2026, about 01:45 ICT); the page had Devpost's placeholder and no gallery. Thumbnail 1500x1000 rendered from the video's Remotion code (`Thumb` composition); 9 gallery images at 1920x1280 are caption-free stills of the video (`--props='{"nocaps":true}'`) under a title band, in order: the problem, Customer blind spots, the panel's reasons, the reply draft, the customer's view, the live warning, the Rovo agent, the admin page, measured results. Each has the same text as its caption. No email or site address appears; the builder's display name shows as in the video. Files stay in the git-ignored video-output/devpost/. Read back from the public page without a sign-in: HTTP 200, 9 gallery photos, captions present, YouTube embed w3E0L8aTQ-4; the submission still reads SUBMITTED 5/5.

## About the project

### Inspiration

In Jira Service Management an agent can write "Hi Dana, the export is fixed, please try again" and post it as an internal note. Dana never sees it. The agent resolves the request, and Dana writes in a week later: "I never heard back."

This is not a rare slip. In 2025 Atlassian changed the default comment on JSM transition screens to "internal note", then added a temporary toggle after pushback; JSDCLOUD-14319 asked for a configurable default (641 votes). Automation rules can post private comments instead of public ones (Atlassian KB), and in 2026 AI agents write in requests too. Changing a note to public afterwards does not notify the customer unless "Public comment edited" is on.

Meanwhile JSM's most-voted open requests are about what the customer can see: view-only fields on the portal (JSDCLOUD-4328, 1,726 votes) and an outgoing email log (JSDCLOUD-4698, 1,520 votes, open since 2017). Support teams cannot see what their customer saw and was told. Earshot shows them.

### What it does

- **Catches misdirected replies.** Seconds after an internal note that reads like a reply to the customer is posted, the request's Earshot panel shows "Dana won't see this: it's an internal note", the sentence behind it and the reasons ("Starts with 'Hi Dana' (Dana is the reporter)", "Resolved 2 minutes later"). It works for notes written by people, automation rules and bots, in English and other languages.
- **One-click fix, previewed.** **Post as reply to customer** opens an editable draft with the internal-only parts removed (mentions of colleagues, internal links, lines such as "FYI team:"). Posting creates a new public comment by the agent, so JSM notifies the customer under its own rules. The original note is never edited or deleted.
- **Busy inside, silent outside.** Open requests where the team kept working internally while the customer heard nothing for N working days.
- **Customer blind spots.** A queue page lists both, with evidence and age, resolved requests first.
- **The customer's view.** A timeline of the request as the customer saw it, with the notification JSM was expected to send for each event, or why it would not ("No email: internal note", "No email: request not shared with Kestrel Logistics"). Earshot says "expected", never "delivered": it cannot see delivery or unsubscribes, and it says so.
- **A Rovo agent, Earshot.** It answers "What has Kestrel Logistics been told this week?", "Which replies did customers never see?" and "Why didn't Dana get an email on FERN-3?" with request keys and quotes, and it can repost a reply after Rovo asks the user to confirm. A reusable skill, customer-communication-check, tells any agent to check what the customer has seen before it replies.
- **One button for the demo.** **Set up the demo** creates the fictional Fernhill Support project with 3 customer organizations, 8 customers at example.com and 40 requests: 5 replies the customer never saw, 3 requests that went silent and 10 notes written to colleagues that must not be flagged.

### How we built it

A pure TypeScript engine, with no Forge imports, holds the detector, the expected-notification model and the customer timeline; the Forge app wraps it in four layers (domain, services, infrastructure adapters, handlers), so every rule is tested without Jira. Rules run first: a greeting naming the reporter or a participant, "you" addressed to the reader, a resolve right after the note, and more. Borderline notes and non-English notes go to Claude Haiku through Forge LLM, and every quote the model returns must be an exact substring of the note.

Everything stays on Atlassian: Forge SQL for findings, the key-value store for settings, Forge Realtime to update the open panel, Forge LLM for the model, a comment trigger and a queue consumer for detection. No egress, no remote; a test fails the build if the manifest declares either, and every production deploy is reported eligible for Runs on Atlassian.

Every list goes through a JQL search as the calling user first, so a person who cannot see a request sees nothing about it from Earshot. Every live step on the development site left a masked proof file in the repository.

### Challenges we ran into

- **The model's hidden reasoning.** Live, the model's answers came back cut off or empty: usage showed 200 of 200 output tokens for a 30-token answer, because Haiku spends tokens on hidden reasoning first. Raising the limit to 1,024 fixed it, test first; the language model then agreed with the label on 7 of 7 borderline notes ([p3-llm.txt](docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-llm.txt)).
- **An agent that guessed an ID.** Asked to repost a reply, Rovo invented a comment ID, because no action returned one. The list action now returns the comment ID and the prompt says never to guess one; the next try posted exactly once ([p3-agent.txt](docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-agent.txt)).
- **A live update that went to the wrong listener.** The video's live take showed a warning 24 s after the note, not the 3 s we had claimed: that 3 s was the server's time, not the panel's. Timed in the browser, 3 of 5 notes waited for the panel's 30-second check (13.7 to 24 s). The panel subscribed to Forge Realtime twice, once before it knew its request, and never ended the first subscription; Realtime delivered some events to that stale one. It now subscribes once the request is known and ends a subscription that resolves after cleanup, test first; then 6 of 6 notes showed through Realtime in 4.0 to 5.7 s ([p3-live-latency.txt](docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-live-latency.txt)).
- **Who acts.** A user's token cannot create a project or a customer, so demo administration runs as the app, while every reply is posted as the user, after an explicit site-admin check.
- **The Jira trash.** A project removed to the trash keeps its key for 60 days, so a second demo setup failed; Earshot now picks the first free key (FERN, then FERN2) instead of ever deleting a project for good.
- **Honest numbers.** The rules alone reach 0.600 recall on the locked blind set, below the 0.90 target met on the dev sets, and the README says so.

### Accomplishments that we're proud of

- A note posted as internal shows its warning in the open panel in a median of 4.2 s (4.0 to 5.7 s over 6 notes, timed in the browser from posting to the panel showing it); the server saves the finding in about 3 s; the goal was 15 s ([p3-live-latency.txt](docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-live-latency.txt), [p2-hero.txt](docs/superpowers/plans/2026-12-13-plan-2-evidence/p2-hero.txt)).
- The demo sets itself up from an empty site in 225 s, 176 s the second time, and ends with exactly 5 unseen replies and 3 silent requests, at 6, 8 and 10 days ([p3-demo.txt](docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-demo.txt), [p3-remove.txt](docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-remove.txt)).
- Rules: recall 0.967 on `eval/dev` (60 notes), 0.950 on `eval/dev2` (40 notes written by an agent that never saw the rules), with 0 false alarms on both; CI fails below 0.90 recall or above 0.15 false alarms ([eval/README.md](eval/README.md)).
- The Rovo agent answered 5 live questions with request keys and quotes and never claimed an email was delivered ([p3-agent.txt](docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-agent.txt)).
- 296 tests; a fresh whole-branch code review before merging; every review finding fixed test first.

### What we learned

People trust a quote more than a score, so every warning carries the sentence behind it. "Expected" is more honest than "sent": Earshot models JSM's notification rules and says what it cannot know. And live checks find what unit tests cannot: the first five challenges above surfaced only when the app ran on a real site.

### What's next for Earshot

- **A pilot with a real support team**, to measure recall and false alarms on their own notes, with the blind set kept as the guard.
- **The reverse check:** a public reply that leaked internal information.
- **A portal card for the customer**, answering JSDCLOUD-4328, -328 and -4636: what the agent sees, the customer sees.
- **Personal data reporting and a Marketplace listing.**

## Testing instructions for judges

The full guide is [JUDGES.md](JUDGES.md) (about 10 minutes). It needs a Jira Service Management site with Rovo, where you are a site admin.

1. Open the installation link (README, Install), choose your site and install.
2. Open Jira settings, then Apps, then **Earshot**, then **Demo**, and press **Set up the demo** (about 4 minutes; keep the page open).
3. Open **Fernhill Support (FERN), then Queues, then Customer blind spots**: 5 replies the customer never saw and 3 requests that went silent.
4. Open **FERN-1**, then Apps, then **Earshot**. Press **Post as reply to customer**, check that the `FYI team:` line is gone, and post.
5. Open the **Customer's view** tab.
6. In Rovo, choose the agent **Earshot** and ask: "What has Kestrel Logistics been told this week?"
7. On any FERN request, add an internal note: "Hi <reporter's first name>, the fix is live now. Please try again." The warning appears in about 5 seconds.

## Additional info (for judges and organizers, not public)

- **Submitter type:** Individual. **Started:** December 13, 2026 (first commit). **New or existing:** New; no runtime code shared with the entrant's other submission (Nightround).
- **App ID:** `ari:cloud:ecosystem::app/9804114d-8fbf-46cc-af17-ecea59f58b28`.
- **Needs (the builder's own answers):** country of residence, self-ratings, eligibility statements.

### How the project meets the main technology requirement

Earshot is a Forge app (Node.js 24 runtime, UI Kit) for Jira Service Management, Jira and Rovo. Nothing runs outside Atlassian: no egress, no remote.

- Jira Service Management: a queue page (`jiraServiceManagement:queuePage`), Customer blind spots; the service desk API for requests, comments, participants, organizations and the customer-visible status; the demo creates a service project, organizations and portal customers.
- Jira: an issue panel (`jira:issuePanel`) with the warning, Post as reply to customer and the Customer's view; comment and issue triggers; a scheduled trigger for the daily sweep; entity properties (`jira:entityProperty`) so queues and JQL can filter on open warnings; an admin page (`jira:adminPage`) with settings, Health and the demo.
- Rovo: the agent Earshot (`rovo:agent`), 6 actions (`action`), 5 read-only and one that posts after confirmation, and the skill customer-communication-check (`rovo:skill`).
- Forge platform: Forge LLM (Claude Haiku) for borderline notes, Forge SQL and the key-value store, a queue consumer, and Forge Realtime to update the open panel.

### Why this category

Earshot is for support teams at B2B software companies: level 1 and 2 agents, their team lead and the project admin. It fixes a communication failure between a business team and its customers, not a developer workflow, and it lands in JSM's most-voted gap: what the customer can see.

### Experience building with Forge

What worked well: the comment trigger, a queue consumer and Forge Realtime put a warning on the agent's open panel in about 4 seconds with no server of our own; UI Kit kept the panel native; the Rovo actions came almost for free once the services existed.

What we struggled with: the identity rules (a user's token cannot carry project or customer administration, and the app needs `manage:jira-configuration` to create a project); Forge LLM's hidden reasoning tokens counting against the output limit; and the Jira trash keeping a project key for 60 days.

What we would improve: documentation of which scopes a user token can carry, Forge LLM usage figures in the console, and a way for an app to purge a project it created from the trash.

### AI tools used

Claude Code (Anthropic) as the main pair programmer: design, plans, code, tests, reviews and the live checks on the development site, with every live step saved as proof. ChatGPT for an early cross-check of the research, which Claude then verified. Inside the app, Forge LLM (Claude Haiku) reads borderline notes, behind rules that run first and an exact-quote check.
