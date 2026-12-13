# P3. Platform answers for the demo and the actions

| # | Question | Answer | Proof | Effect |
|---|---|---|---|---|
| 1 | Template creates a service project; request types; Organizations field | Yes (201). Eight request types, the last "Emailed request". The Organizations field is `customfield_10002`, `schema.custom` `com.atlassian.servicedesk:sd-customer-organizations`, `schema.items` `sd-customerorganization`; no field's `schema.custom` ends in `:sd-customerorganization`. | p3-api.txt | Task 4: `organizationsFieldOf` matches `schema.items` `sd-customerorganization` or `schema.custom` ending `:sd-customer-organizations` (the name match alone depends on the site's language); test first. |
| 2 | Organization create, repeated create, share with desk (`organizationId`) | 201; the same name again answers 201 with the same ID; share 204. | p3-api.txt | none |
| 3 | Customer create, duplicate status, found by `user/search` | 201; duplicate 400 "An account already exists for this email"; `user/search` (by email or name) and `user/picker` find no customer account; the desk customer search finds it only in a desk it already belongs to. | p3-api.txt | Task 4: when the email already has an account and Earshot has no record of it (for example after an uninstall cleared KVS), create the customer with a tagged address (`dana.whitfield+2@example.com`, up to `+5`) instead of searching; test first. |
| 4 | Request on behalf: reporter is a customer; the Organizations field body that works | 201; `PUT issue {fields: {customfield_10002: [<id as number>]}}` 204. | p3-api.txt | none |
| 5 | Internal note through `servicedeskapi` (`public: false`) | 201, `public: false`. | p3-api.txt | none |
| 6 | `properties=earshot-demo` returns the property with the issue | Yes, with `shiftDays` and `before`. | p3-api.txt | none |
| 7 | Transition to done: needs a resolution field? | Two done transitions, "Resolve this issue" and "Cancel request", both with a resolution field. | p3-api.txt | Task 4: `resolve` prefers a done transition whose name does not contain "cancel"; test first. |
| 8 | JQL `Organizations = "name"` | Finds the request (with `"Request Type" is not EMPTY AND updated >= -7d`). | p3-api.txt | none |
| 9 | Organizations changelog format (P2 decision 8) | `field "Organizations"`, `to "[36]"`, `toString "Earshot Temp Org"`: digit IDs and names, as `jsm-map.ts` reads them. | p3-api.txt | none |
| 10 | Organization and project delete statuses | 204 and 204; the project then answers 404. | p3-api.txt | none |

Temporary customer left on the development site: p3-check@example.com.

## Task 10: live checks on the development site

| # | Question | Answer | Proof | Effect |
|---|---|---|---|---|
| 11 | Set up the demo: time, steps, resumes after a failure | Ready in about 225 s (goal 180), 3 requests per press, no timeout, so `DEMO_BATCH` stays 3. Before it worked: `asUser()` on `/rest/api/3/project/{key}` answered `NEEDS_AUTHENTICATION_ERR` even after consent (issue calls as the user answered 200), and `POST /rest/api/3/project` as the app answered 401 "scope does not match" with `manage:jira-project`. Pressing again resumed. | p3-demo.txt, p3-demo-setup.txt | Consent errors pass through `respond()` and actions; project, customer and organization administration runs as the app, request writes as the admin; scopes `manage:jira-configuration` (Create and Delete project need it) in place of `manage:jira-project`, `read:jira-user` dropped. Tests first. |
| 12 | Blind spots on FERN: 5 unseen, 3 silent, label shown | Yes: FERN-1..5 (FERN-2 resolved, FERN-3 "Written by an app", FERN-4 Portuguese), FERN-8/6/7 waiting 10, 8, 6 days; "Demo data: ages are simulated.". The unseen rows' Age reads "today". | p3-judge-path.txt | none |
| 13 | Post as reply on FERN-1 and Customer's view labels | The draft drops the `FYI team:` line; posted; the warning cleared. Customer's view: "No email: internal note", "Expected: email to Dana (reporter), Lee (participant); members of Kestrel Logistics who opted in", footer "Earshot can't see unsubscribes or delivery." | p3-judge-path.txt | none |
| 14 | Live note to warning on FERN-9 (seconds) | Note created to `"result":"finding"`: 4.4, 2.3, 3.1 s on FERN-9/10/11, median 3.1 s; shown in the open panel without a reload. | p3-judge-path.txt | none |
| 15 | Rovo agent: rules kept on 5 questions; repost posted once; caller source | Rules kept on all 5. The first repost was refused: no action returned comment IDs, so Rovo sent a made-up one. After the fix, one public comment by the admin. Caller source: `context.principal.accountId` (the payload also carries one). | p3-agent.txt | `list-unseen-replies` returns `commentId`; the agent prompt says to take it from there and never guess one. Tests first. |
| 16 | Language model on borderline eval notes | 7 of 7 that reached the model agreed with the label (8 posted; b-02 was dropped by the rules because its addressee is not a participant on the demo request). First run: Haiku used 200 of 200 output tokens before a ~30-token answer, which came back cut off or empty. | p3-llm.txt | `maxOutputTokens` 200 to 1024. Tests first. |
| 17 | Remove demo data and set up again (customers reused) | Removed in under 15 s; FERN in the trash until 2027-02-11; HR findings kept. Setting up again failed: a project in the trash keeps its key. After the fix, Fernhill Support 2 (FERN2) was ready in at most 176 s, with no customer create error. | p3-remove.txt | Setup takes the first free key of FERN to FERN9 (`projectvalidate/key`), never a project it did not create; the trash stays. Tests first. |
| 18 | Organizations changelog on FERN-1 (if Task 1 row 9 was not answered) | Answered in row 9; not checked again. | p3-api.txt | none |
