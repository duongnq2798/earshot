# Earshot privacy policy

Earshot is a Forge app for Jira Service Management. It runs entirely on Atlassian's platform
(Runs on Atlassian): it declares no external servers and makes no calls outside Atlassian.

## What Earshot reads

With the permissions of the app, or of the person using it, Earshot reads requests, their
comments (public and internal), participants, organizations and status history. It reads them to
tell agents when a note meant for the customer was posted as internal, and when a busy request
has gone silent for the customer.

## What Earshot stores

Earshot stores data only in its own Forge storage on the customer's Atlassian site.

- **Findings** (Forge SQL): the request key, the comment ID, a score and the reasons for it, the
  evidence quote (at most 240 characters of the note, never the whole comment), the status of the
  finding, and the Atlassian account ID of the person who dismissed or reposted it, with the time.
  Findings are deleted 180 days after they were created, and when the demo project is removed.
- **Language model answers** (Forge SQL): for a borderline note, the verdict and a short quote
  from Atlassian's hosted model, keyed by a hash of the note's text, so the same note is not sent
  twice. These answers are deleted 180 days after they were written.
- **Usage counts** (Forge SQL): the number of language model calls per day.
- **Settings** (Forge key-value store): the switches a Jira admin chooses on Earshot's admin page.
- **Demo data** (Forge key-value store, only if an admin sets up the demo): the fictional demo
  customers' `example.com` addresses and their account IDs, and the state of the demo setup.

Earshot also writes issue properties on requests (whether a request has an open warning, and for
demo requests, the simulated age), so that queues and filters can use them.

## Language model

Borderline notes are checked by a language model through Forge LLM, Atlassian's hosted model
service. The note's text and the display names of the request's reporter and participants are
sent to it; nothing leaves Atlassian's platform. A Jira admin can turn the language model off on
Earshot's admin page, and Earshot then uses its rules only.

## Personal data

Atlassian account IDs and short quotes from comments are personal data. Earshot uses them only to
show warnings to the people who can already see the request. It does not sell, share or send them
anywhere else.

## Contact

Questions about this policy: open an issue in this repository.
