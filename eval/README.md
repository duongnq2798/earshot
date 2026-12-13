# Evaluation sets

`dev/cases.json`: 60 internal notes, 30 written to the customer and 30 to colleagues, across a style matrix (named and generic greetings, no greeting, terse, Spanish, German and French, automation and AI-agent authors, resolved right after; mentions, greetings to colleagues, "you" addressed to colleagues, quotes of the customer, drafts for review, internal references). The rules may be tuned on this set. Names are fictional.

Gate (CI): recall, the share of customer notes the rules send to a finding or to the language model, at least 0.90; false alarm rate, the share of colleague notes the rules turn straight into a warning, at most 0.15. Plan 3 adds `dev2` (written without seeing the rules) and `blind` (locked by sha256, never tuned on), and measures the language model step live.
