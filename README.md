# Earshot

A Forge app for Jira Service Management that shows a support team what the customer actually saw and was told, and catches the replies that never reached the customer.

Status: built for Atlassian Codegeist 2026; version 2.1.0 is deployed to the production environment and shared by installation link (Jira only). Repository: https://github.com/duongnq2798/earshot. Privacy: [PRIVACY.md](PRIVACY.md). Judges: [JUDGES.md](JUDGES.md). Design: [docs/superpowers/specs/2026-12-13-earshot-design.md](docs/superpowers/specs/2026-12-13-earshot-design.md).

## Install

A Jira site admin opens the [installation link](https://developer.atlassian.com/console/install/9804114d-8fbf-46cc-af17-ecea59f58b28?signature=AYABeFPOPHCBUQiambVivXSnE%2FQAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBBaZ1KgneOnkKkN%2BpI52lawAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDKnxlYMZucottjWOuwIBEIA71Zx61qbwH7%2Fv%2FlKQMOi3HJoL2pWEtG6TN%2BFLqYsCLJc8lXkRSVOMcd4f9wb7PberxCibEk2Z8%2FDxu0UAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEe0cXV2AE3fkV8FWLIjEd9AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMrToctnR98a3exxjMAgEQgDt%2FC3pdxFqoQ0YJ%2B51m8dWuao5G%2FEXZ71aVGJRTO1w89dE%2B2SGRMQmUpiEg8GJt5RVaFxKQhwPSFC%2F0wgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYC6%2Fn5QitL1NWs6LtuAyM0AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwUuWOPT999XkaHViUCARCAO7Vv4wgbTYdvb8f9YPkvA1fNHMtCn55P3364yTWjP1kp2qCX8V59zTPPEJ9Lo79oXl7IS6eU1a28v8jAAgAAAAAMAAAQAAAAAAAAAAAAAAAAAPQq9kC3T%2BR8e1P2WFK22s7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJB1QL4EMSc%2BcojVyvV5zm8nPyMiMxVUlhnze1jepC73PRlWV1vTvt8QLLBrTPq3c999s%2FlZ3Pr26rhTQftAlgzHSk%3D&product=jira), presses **Get app** and picks the Jira Service Management site. Then follow [JUDGES.md](JUDGES.md).

## Develop

    npm install
    npm run check

`packages/engine` is the pure TypeScript core (no Forge imports). `apps/forge` is the Forge app (manifest, triggers, resolvers, UI Kit screens). Deploy with `npm run build`, then `forge deploy` from `apps/forge`. Live checks leave masked proof files under `docs/superpowers/plans/`.

## Measured

Rules on `eval/dev` (60 notes; `npx vitest run packages/engine/test/dev-set.test.ts` prints the line): recall 0.967, rules-only recall 0.200, false alarms 0.000.

Rules on `eval/dev2` (40 notes): recall 0.950, false alarms 0.000. Rules on the locked `eval/blind` (40 notes, written without seeing the rules): recall 0.600, false alarms 0.000. Details: [eval/README.md](eval/README.md).

The language model on borderline notes from `eval/dev2` and `eval/blind`, live on the development site: 7 of 7 notes it was asked about classified as labelled (`docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-llm.txt`).

Set up the demo on the development site: 225 s; a second setup after Remove demo data: 176 s (`p3-demo.txt`, `p3-remove.txt` in the same folder).

Note to warning shown in the open panel, timed in the browser on the development site with app 7.10.0 (6 notes, `p3-live-latency.txt`): median 4.2 s, 4.0 to 5.7 s. Before 7.10.0 the panel sometimes missed the live event and showed the warning only at its 30-second check (3 of 5 notes, 13.7 to 24 s); the same file has the cause and the fix.

Note saved to finding on the server (comment created to the "finding" log line): median 3.1 s on the demo (`p3-judge-path.txt`) and 3.7 s over 5 notes (`docs/superpowers/plans/2026-12-13-plan-2-evidence/p2-hero.txt`).
