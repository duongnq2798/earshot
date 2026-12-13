# Earshot: judge guide (about 10 minutes)

Earshot shows a Jira Service Management team what the customer actually saw and was told, and catches replies posted as internal notes that the customer never saw.

1. **Install** Earshot from the installation link in the README, then open Jira settings → Apps → **Earshot** → **Demo** and press **Set up the demo**. It creates the service project Fernhill Support (FERN), three fictional customer organizations, 8 customers at example.com and 40 requests. Measured: 225 seconds (a second setup: 176 seconds). Demo requests say "Demo data: ages are simulated."
2. Open **FERN → Queues → Customer blind spots**. Expect **5** replies the customer never saw (one written by a bot, one in Portuguese, one on a request resolved right after the note) and **3** requests that went silent for 6, 8 and 10 days while the team kept working inside.
3. Open **FERN-1** → Apps → **Earshot**: the warning says why the note reads like a reply to Dana. Press **Post as reply to customer**: the draft has dropped the `FYI team:` line. Post it; the warning clears.
4. Open the **Customer's view** tab: what Dana saw, with the email Jira Service Management was expected to send for each event. Earshot says "expected" because it cannot see delivery or unsubscribes.
5. Open Rovo, choose the agent **Earshot** and ask: "What has Kestrel Logistics been told this week?" Expect the public replies grouped by request key, with quotes.
6. Live: on any FERN request, add the internal note "Hi <reporter's first name>, the fix is live now. Please try again and let us know if it still fails." The warning appears in the open panel in about 3 seconds (measured median on the development site: 3.1 s).

Clean up: Earshot → Demo → **Remove demo data** moves FERN to the Jira trash and deletes the demo organizations; the 8 demo customer accounts stay, because Jira has no way for an app to delete them. A project in the trash keeps its key for 60 days, so setting the demo up again creates Fernhill Support 2 (FERN2); the steps above then use FERN2.

Measured accuracy: rules on `eval/dev2` recall 0.950, false alarms 0.000; on the locked `eval/blind` recall 0.600, false alarms 0.000; the language model agreed with the label on 7 of 7 borderline notes it was asked about. Details: `eval/README.md`.
