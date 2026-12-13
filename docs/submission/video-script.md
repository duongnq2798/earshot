# Earshot demo video: script and shot list

Format: 1920x1080, 3 min 23 s, under the 5 minute limit. Published at https://youtu.be/w3E0L8aTQ-4 (Public). Every scene between the opening cards and the closing card is a live screen recording of Earshot running in Jira on the development site, as the Codegeist rules require ("footage that shows the Project functioning").

How it was made:

- Screen recorded live with ffmpeg (gdigrab) while the app was driven in Chrome; the Jira window was kept in front during each take.
- Narration: ElevenLabs text to speech (voice Matilda, model eleven_multilingual_v2), with character timestamps used for the captions.
- Music: Eleven Music, instrumental, under the narration.
- Edit: the takes are cut with `prep.py` (ffmpeg), then composed in Remotion 4.0.544 (cards, captions, the LIVE IN JIRA label, the real-time counter) and loudness-normalised with ffmpeg. Sources: [video/](video/).
- A real-looking pointer, never an automation cursor. Scenes 3, 6 and 8 were driven through a browser extension that draws its own orange cursor, action labels ("Clicking", "Scrolling down") and a thin orange frame around the page. That overlay was removed in post with `clean2.py`: it finds the overlay in every frame, fills the covered pixels from nearby frames of the same page (shifted when the page scrolled), and draws an ordinary Windows-style pointer that moves along the same path and arrives where each click happened. The crops stay inside the orange frame. Scenes 4, 5 and 7 were shot again with Playwright ([video/playwright/](video/playwright/)), which sends real mouse and keyboard events and draws no cursor; the same pointer image follows its mouse.
- The site address that Rovo shows in its "Referencing" line is blurred. Frames that showed a profile card with an email address, and frames with notifications from other windows, were left out.
- Measured, not scripted: scene 6 was first shot on app 7.9.0, where the warning took 24 s because the panel sometimes missed the Realtime event. After the fix (app 7.10.0 on development, 2.2.0 in production; [p3-live-latency.txt](../superpowers/plans/2026-12-13-plan-3-evidence/p3-live-latency.txt)) it was shot again on FERN2-25: the note was saved at take 7.04 s and the warning appeared at 12.79 s, 5.75 s later, at real speed. An on-screen counter shows the real seconds. The narration's old phrase "About twenty-five seconds later" was cut from the recorded voice, leaving "The warning appears in the open panel, with no reload."
- A tooltip from another window showed for a few seconds at the left edge of the scene 6 take; that corner is blurred.
- Scenes 4 and 5 were first shot on FERN2-1, whose reply was then posted, so the retake uses FERN2-9: also Dana Whitfield at Kestrel Logistics, with an open warning. Its demo note was given the line "FYI team: the root cause was a rounding rule in the invoice job." before the take, so the draft has a team line to leave out, as on FERN2-1. A browser tooltip sliver at the top edge of that take was replaced with the same pixels from a later frame (`fix_tip.py`).
- In the scene 7 retake another window came to the front at 78.9 s; the take was cut at 78.8 s and the rest deleted, so the clip ends on the second answer's list.

| Scene | Length (s) | Screen |
|---|---|---|
| s01-title | 17.0 | Card. Earshot wordmark, "What the customer actually saw and was told." |
| s02-why | 29.0 | Card. An internal note typed out ("Hi Dana, the export is fixed. Please try again."), then "Dana never sees it.", the 2025 default change, and the most voted open requests. |
| s03-blindspots | 26.7 | Live, Fernhill Support 2 (FERN2). From the All open queue, open Customer blind spots: 5 replies the customer never saw (one written by an app, one in Portuguese, one resolved right after the note) and 3 silent requests (6, 8 and 10 days). Real speed. |
| s04-panel | 26.5 | Live, FERN2-9 (Dana Whitfield, Kestrel Logistics). The Earshot panel shows the warning and its reasons. Post as reply to customer opens the draft; the "FYI team" line is left out. Post: "Reply posted to the customer", Warnings (0). Real speed. |
| s05-view | 21.5 | Live, FERN2-9, Customer's view tab: the new public reply (Expected: email to Dana, the reporter, and to Kestrel Logistics members who opted in), the internal note (No email), the share with Kestrel Logistics, and "Earshot can't see unsubscribes or delivery." Real speed. |
| s06-live | 22.5 | Live, FERN2-25. An internal note is typed and saved ("Hi Nina, we added capacity for the Monday peak this morning. ..."). A counter shows real seconds since saving; the warning "Nina won't see this: it's an internal note" appears 5.75 s after saving, with no reload. Real speed. |
| s07-rovo | 26.5 | Live, Rovo chat with the Earshot agent, framed beside the questions. "What has Kestrel Logistics been told this week?" (tool call: What was the customer told). "Which replies did customers never see in FERN2?" (tool call: List unseen replies) lists the internal notes that read like replies, each with a quote. Footage sped up 2 to 5x, marked on screen. |
| s08-admin | 15.0 | Live, Earshot admin page: Language model tab, Health tab (language model calls today against the daily cap), Demo tab. Real speed. |
| s09-close | 21.3 | Card. 95% of notes found by the rules on dev2 (40 notes), 0 false alarms; 60% on the locked blind set. Repository link. |

## Narration

### s01-title

This is Earshot, a Forge app for Jira Service Management. It shows a support team what the customer actually saw and was told, and it catches the replies that never reached them. Everything after this card is the app running live, in Jira.

### s02-why

In Jira Service Management, an agent can write: Hi Dana, the export is fixed, please try again. And post it as an internal note. Dana never sees it. The request gets resolved, and a week later Dana writes: I never heard back. In 2025 the default comment on transition screens became an internal note, and the most voted open requests for the product are about what the customer can see.

### s03-blindspots

The demo is the fictional Fernhill Support desk, set up by one button on Earshot's admin page. The team lead opens Customer blind spots. Five replies the customer never saw: one written by a bot, one in Portuguese, one on a request resolved right after the note. And three requests where the team kept working inside, while the customer heard nothing for six, eight and ten days.

### s04-panel

On the request, the Earshot panel says why: the note opens with Hi Dana, and Dana is the reporter. Post as reply to customer opens a draft with the internal parts removed. Here the line for the team is gone. The agent posts it as a new public reply, so Jira sends the customer its usual notification. The original note is never edited, and the warning clears.

### s05-view

The Customer's view tab replays the request as the customer saw it: the public replies, the status names they saw, and for every event, the email Jira Service Management was expected to send, or why it would not. Earshot says expected, never delivered, because it cannot see delivery or unsubscribes.

### s06-live

Now live. An agent posts an internal note that reads like a reply to the customer. A comment trigger reads it, the rules score it, and borderline notes go to Claude Haiku through Forge LLM, which must quote the note exactly. The warning appears in the open panel, with no reload.

### s07-rovo

The Rovo agent Earshot answers from the same data. What has Kestrel Logistics been told this week? It lists the public replies by request key, with quotes. Which replies did customers never see? It lists them, and it can repost one after Rovo asks the user to confirm. Its actions and a reusable skill let any agent check what a customer has seen before it replies.

### s08-admin

The admin page holds the settings, a Health tab with today's model calls against a daily cap, and the demo. Everything runs on Atlassian: no outside server, no egress.

### s09-close

Measured, not claimed. On a second set of forty notes, the rules found ninety-five percent, with no false alarms. On the locked blind set, written without seeing the rules, they found sixty percent, and the README says so. Earshot. A second pair of ears for everyone who talks to your customers.
