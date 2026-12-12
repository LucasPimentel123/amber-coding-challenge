---
name: review-pr
description: Review a pull request in this repo (server and ui) for behavior-breaking bugs, tenancy leaks, non-idempotent operations and architecture violations, with file:line evidence, capped nits and delta-only re-reviews. Use when asked to review a PR, a branch or the current diff, or to re-review a PR after new commits.
---

# Review instructions

## Review priorities

Follow the [review priorities](../../../AGENTS.md#pull-request-reviews). Mark a finding 🔴 Blocking
only when it violates an acceptance criterion, breaks a common workflow or puts security or data
integrity at risk. Identify the input or action and the observable consequence.

- **Brand data leaks across brands.** A query or repository method over brand-scoped data that does
  not filter by `brandId`, a use case or repository method whose object argument does not require
  `brandId`, a `brandId` read from the request body instead of the active brand, a brand-scoped route
  mounted outside `BRAND_SCOPE_PATH` (`/api/brands/:brandSlug`, behind the `brandScope` middleware) or
  reading the brand from the `brandSlug` path param instead of `c.var.brand`, or a brand-scoped child
  table without the composite foreign key `(brand_id, parent_id)` to a parent with
  `UNIQUE (brand_id, id)`, a brand-scoped table without `brandIsolationPolicy(t.brandId)`, or a
  repository over brand-scoped data that queries `db` directly instead of
  `BrandScopedDatabase.run({ brandId, work })`.
- **Duplicate effects.** Trace retries, double clicks and concurrent requests where they can change
  business state. Show the sequence that duplicates a confirmation, negotiation turn, capacity change
  or PO, or leaves an operation in an incorrect state. Follow the issue's intended retry behavior.
- **Wrong business results.** Incorrect totals, quantities, prices, statuses or state transitions in
  quotations, negotiations or purchase orders; a race that lets the same quotation, offer or PO be
  confirmed, accepted or issued twice.
- **Bad input accepted silently.** An XLSX, CSV row or API payload parsed wrong or partially instead of
  rejected with an error that names the file, line or field.
- **Data integrity.** A response or event reports success before the transaction commits.
- **Error handling.** A common input produces a 500, leaks internals or breaks the API contract.

Mark recoverable edge cases, usability and maintainability findings 🟡 Non-blocking. Mark style and
speculative suggestions Optional. Avoid requesting production infrastructure for hypothetical failures.

## Related failures

Check sibling paths when they share the affected behavior. Separate unrelated pre-existing findings
from blockers for the current issue.

## Evidence bar

- Behavior claims cite a `file:line` in the source, not an inference from naming.
- NEVER bless code you did not verify. "Checked and OK" / positive claims are allowed only
  with a `file:line` citation proving the property (e.g. "atomic because X takes the lock at
  `foo.ts:42`"). An unverified positive is worse than silence — omit it.

## Keep reviews short

Report at most five non-blocking and optional items combined. If there are no blockers, open with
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
- **Use cases** coordinate multiple steps with injected dependencies and a single `execute` method.
  A simple read can skip the use case. Rules are imported directly, never injected or mocked.
- **Routes** validate with Zod, call a use case or an injected typed query for a simple read and
  return the status. Keep business decisions and SQL out of routes. Check brand scope and RLS
  for standalone queries just as for repositories.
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
surface. Re-check prior blockers against current HEAD, suppress prior non-blocking and optional
findings, and never invent new findings whose root cause is wholly
outside the delta. If the requested head equals the reviewed SHA, run a full pass over the
command's frozen target-merge-base-to-head snapshot instead of an empty delta.
