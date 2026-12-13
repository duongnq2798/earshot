# Earshot

A Forge app for Jira Service Management that shows a support team what the customer actually saw and was told, and catches the replies that never reached the customer.

Status: in development for Atlassian Codegeist 2026. Design: [docs/superpowers/specs/2026-12-13-earshot-design.md](docs/superpowers/specs/2026-12-13-earshot-design.md).

## Develop

    npm install
    npm run check

`packages/engine` is the pure TypeScript core (no Forge imports). Live checks leave masked proof files under `docs/superpowers/plans/`.
