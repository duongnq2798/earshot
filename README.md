# Earshot

A Forge app for Jira Service Management that shows a support team what the customer actually saw and was told, and catches the replies that never reached the customer.

Status: built for Atlassian Codegeist 2026; version 2.0.0 is deployed to the production environment and shared by installation link (Jira only). Repository: https://github.com/duongnq2798/earshot. Privacy: [PRIVACY.md](PRIVACY.md). Judges: [JUDGES.md](JUDGES.md). Design: [docs/superpowers/specs/2026-12-13-earshot-design.md](docs/superpowers/specs/2026-12-13-earshot-design.md).

## Develop

    npm install
    npm run check

`packages/engine` is the pure TypeScript core (no Forge imports). `apps/forge` is the Forge app (manifest, triggers, resolvers, UI Kit screens). Deploy with `npm run build`, then `forge deploy` from `apps/forge`. Live checks leave masked proof files under `docs/superpowers/plans/`.

## Measured

Rules on `eval/dev` (60 notes; `npx vitest run packages/engine/test/dev-set.test.ts` prints the line): recall 0.967, rules-only recall 0.200, false alarms 0.000.

Rules on `eval/dev2` (40 notes): recall 0.950, false alarms 0.000. Rules on the locked `eval/blind` (40 notes, written without seeing the rules): recall 0.600, false alarms 0.000. Details: [eval/README.md](eval/README.md).

The language model on borderline notes from `eval/dev2` and `eval/blind`, live on the development site: 7 of 7 notes it was asked about classified as labelled (`docs/superpowers/plans/2026-12-13-plan-3-evidence/p3-llm.txt`).

Set up the demo on the development site: 225 s; a second setup after Remove demo data: 176 s (`p3-demo.txt`, `p3-remove.txt` in the same folder).

Note to warning on the demo (FERN-9, 10, 11; `p3-judge-path.txt`): median 3.1 s.

Note to warning on the development site (5 notes, `docs/superpowers/plans/2026-12-13-plan-2-evidence/p2-hero.txt`): median 3.7 s.
