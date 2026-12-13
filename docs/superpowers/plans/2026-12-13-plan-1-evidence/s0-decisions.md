# S0. Day-one spike: answers and their effect

| # | Question (spec §12.1) | Answer | Proof | Effect on Plan 2 or 3 |
|---|---|---|---|---|
| 1 | Does `servicedeskapi/request/{key}/status` return the customer-facing name? | Yes. It returns "Being worked on" where Jira says "In Progress", and it applies the current mapping to past history entries too; history is newest first | s2-status-name.txt | Timeline uses servicedeskapi names for `customerTo`. Because old entries are renamed to today's mapping, the timeline labels them "status as customers see it today" rather than claiming the exact words shown at the time |
| 2 | Does the comment trigger carry public/internal? | Event: yes, `comment.jsdPublic` (false for the internal note, true for the reply). REST: yes, same values; the internal note also has property `sd.public.comment`, the reply `sd.allow.public.comment` | s3-comment-trigger.txt | The trigger scores straight from the event payload: no extra REST call per comment |
| 2b | Trigger delay | 2,015 ms (internal note) and 971 ms (reply); median about 1.5 s | s3-comment-trigger.txt | Well under 10 s: the 15-second goal from note to warning holds |
| 3 | Realtime from back end | Global channel only, IDs only | s4-known.md | Panel re-fetches on event |
| 4 | Indexed issue properties | Yes | s4-known.md | `jira:entityProperty` as specified |
| 5 | JSM default customer notifications | List in S1; defaults not documented | s1-notification-docs.md | `JSM_DEFAULT_SETTINGS` as in Task 6 |
| 6 | Comment as a customer | No; requests can be raised on behalf | s4-known.md | Demo uses request descriptions |

Spike ran on the development site's sample HR project (request HR-67), not on any demo project. The customer-facing status name was restored afterwards; the two "Probe" comments remain on HR-67.
