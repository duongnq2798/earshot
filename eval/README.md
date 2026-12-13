# Evaluation sets

`dev/cases.json`: 60 internal notes, 30 written to the customer and 30 to colleagues, across a style matrix (named and generic greetings, no greeting, terse, Spanish, German and French, automation and AI-agent authors, resolved right after; mentions, greetings to colleagues, "you" addressed to colleagues, quotes of the customer, drafts for review, internal references). The rules may be tuned on this set. Names are fictional.

`dev2/cases.json`: 40 notes (20 to the customer, 20 to colleagues) written by a subagent that never saw the rules, from the same style matrix plus Italian and Portuguese. Gated in CI like `dev`. Its first run missed 6 customer notes (recall 0.700); one round of rule changes, each pinned by a rule test in our own wording (`rules-2`: a customer's first name and a comma as a greeting, "as you described" and "your domain" style references, opening thanks for what the reader sent, "it should work", "reply once it is done"), brought it to 0.950.

`blind/cases.json`: 40 notes written the same way by a second subagent, locked by `blind/cases.json.sha256` (hashed with LF line endings) before any run, never tuned on. Its test checks the lock and prints the numbers without gating.

Gate (CI) for `dev` and `dev2`: recall, the share of customer notes the rules send to a finding or to the language model, at least 0.90; false alarm rate, the share of colleague notes the rules turn straight into a warning, at most 0.15.

Measured (rules, `rules-2`): dev recall 0.967, false alarms 0.000; dev2 recall 0.950, false alarms 0.000; blind recall 0.600, false alarms 0.000. The blind number is the honest one for notes the rules have never seen: 8 of its 20 customer notes (mostly notes without a greeting) get no warning, while no note to colleagues becomes a warning. The language model step, measured live in Plan 3 Task 10: 7 of 7 borderline notes that reached the model classified as labelled (8 posted; one was dropped by the rules because its addressee is not a participant on the demo request); see `docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-llm.txt`.
