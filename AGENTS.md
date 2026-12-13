# Amber Coding Challenge

Procurement app for brands: a brand uploads a supplier quotation (XLSX), the system extracts and
matches it against the product catalog, AI agents negotiate with suppliers, the brand agent
recommends the best offer, and the brand converts it into a Purchase Order.

## Context

- Challenge brief: `local-storage/context/` (gitignored, may not exist
  in every checkout).
- Plan: [ROADMAP.md](ROADMAP.md). Each version is a GitHub milestone; its issues and acceptance
  criteria are the source of truth for scope.
- The catalog covers multiple brands. Brand data must never leak across brands.

## Scope and delivery

The brief estimates 14–20 hours of focused work. Follow the issue order in [ROADMAP.md](ROADMAP.md)
and use each milestone's demo to decide when to move on.

- `priority:p0` covers the required buyer journey, security, data integrity, critical tests and
  handoff (run instructions and video).
- `priority:p1` covers review UX, polish, additional coverage and explanatory docs after P0 works.
- `priority:p2` covers production improvements outside the challenge.

Choose the smallest change that meets the issue's acceptance criteria. Reuse the current stack
and discuss new architectural dependencies before introducing them. Fix failures on common inputs
and anything that risks wrong commercial data or cross-brand access. Defer uncommon recoverable
cases until there is evidence they matter. Keep tests focused on business rules, critical failures
and integration boundaries.

## Pull request reviews

- **Blocking** findings break an acceptance criterion, common workflow, security, brand isolation
  or data integrity. Give a concrete example and resolve these before merging.
- **Non-blocking** findings concern recoverable edge cases, usability or maintainability. Keep fixes
  proportional to their impact. Defer unrelated improvements.
- **Optional** suggestions cover style or speculative improvements. They do not hold up delivery.

## Layout

- `server/`: API (Bun + Hono, Postgres). Read [server/AGENTS.md](server/AGENTS.md) before changing it.
- `ui/`: web app (Vite + React)
- `docker-compose.yml`: runs db, server and ui together.

## Working here

- Everything runs in Docker: `docker compose up --build`, then open http://localhost:5173.
  Run tooling inside containers (`docker compose exec server bun ...`); nothing is installed on the host.
- The backend is a modular monolith: one API, one database, organized by domain module.
- Keep changes scoped to the issue being worked on. Discuss open architecture choices such as
  negotiation orchestration before committing to them.
- Add a short comment above every regular expression explaining what it matches and what any
  captured values represent.
- For other comments, include only information that cannot be inferred from the codebase, such as
  undocumented behavior of an external component. Avoid comments that restate the code, label
  sections, or repeat what the docs in this repo already say.
