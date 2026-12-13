# Earshot

A Forge app for Jira Service Management that shows a support team what the customer actually saw and was told, and catches the replies that never reached the customer.

Status: in development for Atlassian Codegeist 2026; the Forge app runs on the development environment. Design: [docs/superpowers/specs/2026-12-13-earshot-design.md](docs/superpowers/specs/2026-12-13-earshot-design.md).

## Develop

    npm install
    npm run check

`packages/engine` is the pure TypeScript core (no Forge imports). `apps/forge` is the Forge app (manifest, triggers, resolvers, UI Kit screens). Deploy with `npm run build`, then `forge deploy` from `apps/forge`. Live checks leave masked proof files under `docs/superpowers/plans/`.

## Measured

Rules on `eval/dev` (60 notes; `npx vitest run packages/engine/test/dev-set.test.ts` prints the line): recall 0.967, rules-only recall 0.200, false alarms 0.000. The language model step is measured live in a later plan.

Note to warning on the development site (5 notes, `docs/superpowers/plans/2026-12-13-plan-2-evidence/p2-hero.txt`): median 3.7 s.
