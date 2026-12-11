---
name: review-pr
description: Review a pull request in this repo (server and ui) for behavior-breaking bugs, tenancy leaks, non-idempotent operations and architecture violations, with file:line evidence, capped nits and delta-only re-reviews. Use when asked to review a PR, a branch or the current diff, or to re-review a PR after new commits.
---

# Review instructions

## What Important means here

Reserve 🔴 Important for findings that would break behavior:

- **Brand data leaks across brands.** A query or repository method over brand-scoped data that does
  not filter by `brandId`, a use case or repository method whose object argument does not require
  `brandId`, a `brandId` read from the request body instead of the active brand, a brand-scoped route
  mounted outside `BRAND_SCOPE_PATH` (`/api/brands/:brandSlug`, behind the `brandScope` middleware) or
  reading the brand from the `brandSlug` path param instead of `c.var.brand`, or a brand-scoped child
  table without the composite foreign key `(brand_id, parent_id)` to a parent with
  `UNIQUE (brand_id, id)`, a brand-scoped table without `brandIsolationPolicy(t.brandId)`, or a
  repository over brand-scoped data that queries `db` directly instead of
  `BrandScopedDatabase.run({ brandId, work })`.
- **A state-changing operation is not idempotent.** Every operation that changes state (seed, upload
  and extraction, matching confirmation, negotiation turns and runners, PO issuing, retried LLM calls)
  must converge to the correct state however many times it runs and wherever the previous run
  stopped. Flag it when running it twice (a retry, a double click, a restarted runner) creates a
  second row or applies an effect twice; when a step replays what the previous run meant to do (a
  counter incremented, a list appended, a step index trusted from the request) instead of reading the
  current state and applying only the difference; when a check-then-insert sits outside a transaction;
  when a lock, temporary file, half-written record or claimed job left by a crash is not recognizable
  as stale by evidence that holds wherever the run stopped (e.g. a lease with an expiry); or when a
  file is written in place instead of to a temporary path renamed into place. If the outcome depends
  on what a previous run left behind, a reconciliation step must exist. Name the retry or crash point
  and the wrong state it produces.
- **Wrong business results.** Incorrect totals, quantities, prices, statuses or state transitions in
  quotations, negotiations or purchase orders; a race that lets the same quotation, offer or PO be
  confirmed, accepted or issued twice.
- **Bad input accepted silently.** An XLSX, CSV row or API payload parsed wrong or partially instead of
  rejected with an error that names the file, line or field.
- **Data integrity.** A side effect that reports success (event, message, response) running inside
  the transaction instead of after the commit; raw `sql`/`sql.raw` with hand-written column names.
- **Errors surface as 500s or leak internals.** A domain exception carrying an HTTP status, a route
  mapping errors itself instead of throwing from `shared/exceptions/` and letting the global handler
  (`handleError` in `shared/interfaces/http/error-handler.middleware.ts`) map it, or a new exception
  with no mapping there. Every error response has the `{ error: { code, message } }` body, with the
  code in `ErrorCode`; a request schema rejects through `rejectInvalidRequest`.

Everything else (naming, structure, style, missing tests for non-critical paths) is a 🟡 Nit unless
it hides one of the above.

## Blast radius: sweep beyond the diff

When the diff fixes a bug that follows a pattern (e.g. an ungated `captureException`, a
wrong import depth, a missing guard), grep for the SAME pattern in sibling files/routes and
report the count and locations. A fix that leaves 18 identical instances untouched is
incomplete — say so in the summary. Cite the sibling occurrences with `file:line`.

## Evidence bar

- Behavior claims cite a `file:line` in the source, not an inference from naming.
- NEVER bless code you did not verify. "Checked and OK" / positive claims are allowed only
  with a `file:line` citation proving the property (e.g. "atomic because X takes the lock at
  `foo.ts:42`"). An unverified positive is worse than silence — omit it.

## Cap the nits

Report at most five 🟡 Nits per review. If there are more, add "plus N similar items" to the
summary instead of posting them inline. If everything found is a Nit, open the summary with
"No blocking issues."

## Always check

- **Tenancy end to end.** Follow every new or changed read and write from route to query and confirm
  the `brandId` filter at each hop. Brand-scoped data needs an integration test proving one brand
  cannot read or modify another's rows.
- **Tests at the right level.** New rules have unit tests without mocks; use cases, repositories,
  tenancy and concurrency have integration tests in `tests/integration/` against real Postgres that
  build their data with the factories. Nothing that can run locally is mocked; only the LLM provider
  and external services are replaced, by fakes in `tests/integration/__fakes__/`. UI tests render the
  real router and query client (`ui/tests/support/render-app.tsx`) and mock only the HTTP API, with
  MSW at the network boundary; fixtures and handlers are typed from the Hono client
  (`InferResponseType`, `InferRequestType`).
- **Docs follow the change.** README, `AGENTS.md`, `server/AGENTS.md` and `ROADMAP.md` still describe
  what the code does.
- **Comments.** Only information the code cannot carry (e.g. undocumented behavior of an external
  component). Flag comments that restate the code, label sections or repeat the repo docs.
- **UI.** Data comes from the typed Hono client built on `AppType`, never from hand-written request
  or response types. Every brand-scoped call uses the active brand from the `$brandSlug` route param
  (`useActiveBrand`), its query key starts with `brandKeys.scope(brandSlug)`, and placeholder data never
  comes from another brand (`keepPreviousDataOfBrand`). shadcn components import `cn` from
  `@/lib/utils`.
- **Secrets and config.** No `.env`, credentials or API keys committed; new settings get a default and
  an entry in `.env.example`.

## Architecture (server)

`server/AGENTS.md` is the source of truth; check the diff against it:

- **Layer direction** is `interfaces → application → domain ← infrastructure`. `domain` imports no
  other layer and no I/O library (Drizzle, Hono, LLM SDK, file parser). `application` imports only
  `domain`. Drizzle, SDKs and parsers appear only in `infrastructure`.
- **Placement.** Code with `await` is not in `domain`. An `if` about price, quantity, status or
  eligibility is a pure function in `domain/rules`, with time and ids passed in. Step ordering is a use
  case.
- **Use cases** are one class per file with a single `execute({ brandId, ... })` taking one object argument and dependencies typed
  by domain interfaces, injected through the constructor. Rules are imported directly, never injected
  or mocked.
- **Routes** validate with a Zod schema from `requests/`, call one use case and return the status: no
  business rule and no database access.
- **Wiring.** Only `<module>.module.ts` calls `new` on concrete classes; a new module is mounted in
  `app.ts`.
- **Between modules** dependencies follow `catalog ← quotations ← negotiations ← purchase-orders`. A
  module uses another's domain types and interfaces only; `shared/` never imports from `modules/`
  (except the schema barrel and seed in `shared/infrastructure/database`).
- **Files and quality.** kebab-case with role suffixes, relative imports, no non-null assertions on
  lookups, no magic numbers or duplicated shapes, derived keys and formats built in one place.

## Re-review

After the first standard review, subsequent on-demand re-reviews use the
latest reviewed GitHub `commit_id` as the baseline, revalidate every standard review posted
at that SHA, and use the command's frozen PR head as the endpoint. Review only commits and
hunks in that SHA range; unchanged code may be read for context but is not a new-finding
surface. Re-check prior Important findings against current HEAD (an omitted fix can remain
Important), suppress prior Nits, and never invent new findings whose root cause is wholly
outside the delta. If the requested head equals the reviewed SHA, run a full pass over the
command's frozen target-merge-base-to-head snapshot instead of an empty delta.
