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

## Layout

- `server/`: API (Bun + Hono, Postgres). Read [server/AGENTS.md](server/AGENTS.md) before changing it.
- `ui/`: web app (Vite + React)
- `docker-compose.yml`: runs db, server and ui together.

## Working here

- Everything runs in Docker: `docker compose up --build`, then open http://localhost:5173.
  Run tooling inside containers (`docker compose exec server bun ...`); nothing is installed on the host.
- The backend is a modular monolith: one API, one database, organized by domain module.
- Keep changes scoped to the issue being worked on; discuss before making architecture decisions
  that aren't settled yet (e.g. LLM provider, orchestration).
- Comments: write one only for information that cannot be inferred from the codebase itself, such as
  the behavior of an external component that isn't documented. Otherwise the code is the source of
  information: no comments that restate the code, label sections, or repeat what the docs in this repo
  already say.