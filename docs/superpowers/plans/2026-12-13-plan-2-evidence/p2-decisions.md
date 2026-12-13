# P2. Development deploy: live answers and their effect

| # | Question | Answer | Proof | Effect on Plan 3 |
|---|---|---|---|---|
| 1 | Median time from internal note to saved finding (goal: at most 15 s) | 3.7 s over 5 notes (2.7 to 7.6 s; the language model path is the slowest). Warnings shown in the open panel without reload: 4 of the 4 notes posted while it was open (3 at once through Realtime, 1 only at the 30 s poll). The very first note after the first install failed with a Forge SQL error before the migrations ran; the same text posted again took 3.0 s. | p2-hero.txt | The demo video shows measured timing; the first-install miss is caught only when someone opens the panel (catch-up); the daily sweep does not re-score notes. Plan 3 may retry the trigger on a database error. |
| 2 | Post as reply creates one public comment by the agent, also when pressed twice | Yes: two actions, two public comments by the agent (`atlassian`), with both buttons pressed twice on the second. | p2-repost.txt | None. |
| 3 | Does editing a note fire `avi:jira:commented:issue`? Does changing it to public fire any trigger? Does deleting fire `avi:jira:deleted:comment`? | Edit: yes (the note is checked again, no duplicate warning). Change to public: yes, the same comment trigger; the warning cleared without a reload. Delete: yes (`comment deleted`). | p2-comment-events.txt | Decision 6 holds: no separate comment-updated trigger is needed. |
| 4 | Customer's view labels and footer as specified | Yes. Live finding fixed during this task: after an in-place refresh the table kept the old row order; tables are now keyed by their rows and stayed in order on the next check. | p2-customer-view.txt, p2-llm.txt | None. |
| 5 | `issue.property[earshot].unseen = "true"` finds the request | Yes (HR-67; property `{openFindings: 2, silentOutside: "false", unseen: "true"}`). | p2-jql.txt | The agent action can rely on this JQL. |
| 6 | Blind spots page and admin page work for the HR project | Yes: both open findings listed with their quotes; settings saved ("Saved the settings for HR."); Health shows calls against 200. | p2-pages.txt | None. |
| 7 | Borderline note reaches the language model and Health counts the call | Yes: queued, then confirmed as a finding about 4 s later; Health went from 2 to 3 of 200. | p2-llm.txt | None. |
| 8 | Organizations changelog format | Not checked: no organization on the development site. | p2-organizations.txt | Plan 3 checks it on the demo request it sets up, if that request uses an organization. |

Fixes made during the live checks (each test first): Forge bundling needs emit (tsconfig `noEmit` moved to the type-check script); error logs name the failed migration and error codes; the panel says when live updates are off; tables redraw in order when rows change.

Test comments left on HR-67: 87315, 87316, 87317, 87318, 87319, 87321, 87322 (public), 87323 (public), 87324. Comment 87320 (team note) was deleted in Step 5.
