# Server

Bun + Hono + Drizzle (Postgres). A modular monolith: one folder per domain module, and the same four
Clean Architecture layers inside each one. The reasoning is in [Decisions.md](Decisions.md) (002).

## Layout

```
src/
├── server.ts                      # entry point
├── app.ts                         # composition root: global middlewares, mounts each module, exports AppType
├── modules/<module>/
│   ├── <module>.module.ts         # wiring: new repositories → services → use cases → routes
│   ├── domain/
│   │   ├── types/                 # business types
│   │   ├── rules/                 # pure functions: the business decisions
│   │   ├── repositories/          # <name>.repository.interface.ts
│   │   └── services/              # interfaces of external services
│   ├── application/
│   │   ├── use-cases/             # <verb-noun>.usecase.ts: one class, one execute()
│   │   └── services/              # <name>.service.ts: steps reused by use cases (e.g. prompt + LLM call)
│   ├── infrastructure/
│   │   └── database/              # <module>.schema.ts (Drizzle tables), <name>.repository.ts
│   └── interfaces/
│       └── http/                  # <module>.routes.ts, requests/<name>.request.ts (Zod)
└── shared/                        # same layers, for what no single module owns
    ├── infrastructure/database/   # db client, schema barrel, push, seed
    └── interfaces/http/           # health routes, global middlewares
```

Modules follow the roadmap: `catalog` (brands and products) exists; `quotations`, `negotiations` and
`purchase-orders` come next. Create a folder only when it gets its first file.

## What each layer does

Dependencies point inward: `interfaces → application → domain ← infrastructure`.

- **domain** imports nothing from the other layers and no I/O library (no Drizzle, Hono or LLM SDK).
  `rules/` holds every business decision as a pure function: data in, data out, no `await`. Time and
  ids come in as parameters. Rules are imported directly, never injected and never mocked.
- **application** imports only `domain`. A use case is a class that receives its dependencies in the
  constructor, typed by domain interfaces, and exposes a single `execute({ brandId, ... })` that takes
  one object argument. It sets the
  order of the steps (load, decide with a rule, persist) and knows nothing about HTTP or Drizzle.
- **infrastructure** implements the domain interfaces. It is the only place that touches Drizzle, an
  LLM SDK or a file parser. A repository receives `db` in its constructor.
- **interfaces** is Hono: validate the request with Zod, call one use case, return the status. No
  business rule and no database access here.
- **`<module>.module.ts`** is the only place that calls `new` on concrete classes. It builds one
  instance of each and returns `{ routes }` (plus background runners, when a module has them).

Where does this code go? It has `await`: not `domain`. It is an `if` about price, quantity, status or
eligibility: `domain/rules`. It is "first this, then that": a use case. It imports Drizzle or an SDK:
`infrastructure`. It mentions a status code: `interfaces`.

## Conventions

- **Classes for I/O, functions for rules.** Anything that does I/O is a class with constructor
  injection (`private readonly`), one per file, `export default class`. Pure rules are exported functions.
- **Object args.** Functions and methods take one object argument, not positional ones, so call sites
  name every value. Skip it only on hot paths (per-row parsing in a tight loop).
- **Tenancy.** `brandId` is a required field of the object argument of every `execute` and of every
  repository method over brand-scoped data, and every such query filters by it. Brand data must never
  leak across brands. Brand-scoped routes are mounted in `app.ts` under `BRAND_SCOPE_PATH`
  (`/api/brands/:brandSlug`), behind the `brandScope` middleware, and read the active brand from
  `c.var.brand`. Row-level security is the floor under that filter (Decisions.md, 003): every
  brand-scoped table declares `brandIsolationPolicy(t.brandId)`, and a repository over brand-scoped
  data receives `BrandScopedDatabase` instead of `db` and runs its queries in `run({ brandId, work })`,
  which switches to the `amber_app` role and sets the active brand for that transaction only.
- **Routes, not controllers (Hono RPC).** `<module>.routes.ts` exports a function that receives the
  use cases and returns a chained `new Hono()` with inline handlers. `app.ts` mounts it with a chained
  `.route()`, which is what makes `AppType` type the UI client. Controller classes break that inference.
- **AI proposes, the domain decides.** LLM output is untrusted input: it goes through a `domain/rules`
  function before it becomes state. Prompts live in the module's `application/`. LLM calls go through
  one interface (`shared/domain/services/llm.service.ts`) with a class per provider in
  `shared/infrastructure/llm/`.
- **Errors.** Throw domain exceptions from `shared/exceptions/` (not found, conflict, business rule).
  They carry no HTTP status; only the global error handler maps them to one. Every error response
  has the same body, `{ error: { code, message } }` (`shared/interfaces/http/error-response.ts`).
- **Between modules.** Dependencies follow the business flow: `catalog ← quotations ← negotiations ←
  purchase-orders`. A module may use another module's domain types and interfaces; only a
  `*.module.ts` instantiates another module's concrete class.
- **Drizzle schemas.** `drizzle-kit push` runs on every start, and two of its behaviors (0.31) make it
  report a false diff that stops the server from starting. Auto-generated constraint names keep
  camelCase keys even with `casing: "snake_case"`, so name every constraint and index explicitly, in
  snake_case. Composite keys are read back in table column order, so `brand_id` is the first column of
  every brand-scoped table. For tenancy, a brand-scoped parent table adds `UNIQUE (brand_id, id)` and
  its children reference it with a composite foreign key `(brand_id, parent_id)`, so the database
  itself rejects a row that points at another brand's data. Push also creates policies without their
  `USING`/`WITH CHECK` expressions and drops any policy missing from the schema, so policies are
  declared in the schema and `push.ts` applies their expressions afterwards.
- **`shared/` never imports from `modules/`**, except `shared/infrastructure/database`: the schema
  barrel and the seed must know every module's tables.
- **Files.** kebab-case with the role as suffix: `.usecase.ts`, `.service.ts`, `.repository.ts`,
  `.repository.interface.ts`, `.schema.ts` (Drizzle), `.request.ts` (Zod), `.routes.ts`, `.module.ts`,
  `.middleware.ts`. Use relative imports, not tsconfig path aliases: the UI type-imports `AppType`
  from this package and aliases would not resolve there.
- **Tests.** In `tests/`, mirroring `src/`. Don't mock what you can run: Postgres runs locally, so
  nothing that talks to it is mocked. `tests/unit/`: rules, with no mocks. `tests/integration/`: use
  cases, repositories, tenancy and concurrency against real Postgres, wired with the real
  repositories. Only what can't run locally (the LLM provider, external services) is replaced, by a
  fake class that implements the domain interface (`tests/integration/__fakes__/*.fakes.ts`).
  `tests/evals/`: real LLM, outside CI.
- **Running tests.** Vitest, with the `unit` and `integration` projects in `vitest.config.ts`
  (`bun run test`, `test:unit`, `test:integration`, `test:watch`). The evals have their own config
  (`vitest.evals.config.ts`, `bun run test:evals`), so `bun run test` never calls a real LLM, and
  `vitest.config.ts` blanks `OPENAI_API_KEY` for the other projects. Import `describe`/`it`/`expect`
  from `vitest`; there are no globals. Integration tests run one file at a time against the database
  named after `DATABASE_URL` plus `_test`, which the global setup creates and pushes the schema to.
  Every table is truncated before each test, so a test creates its own data with the factories in
  `tests/integration/__factories__/*.factories.ts` and never relies on the seed.

## Code quality

These apply to every file, scripts included (`push.ts`, `seed/`).

- **One level of abstraction per function.** A function either orchestrates named steps or does one
  step. If it both decides the order and builds SQL or parses input, split it. The orchestrator
  should read like a list of what happens.
- **Derive once, reuse.** A composite key, a parsed field or a format (`${brandId}:${code}`) comes from
  one function or constant. Never rebuild it inline in a second place, and never compute the same
  derived value twice for the same input.
- **No non-null assertions (`!`) on lookups.** If a missing value is a bug, fetch it with a helper that
  throws and says what was missing.
- **No magic numbers or duplicated shapes.** Counts, header strings and offsets are derived from one
  constant (e.g. a columns array), not repeated by hand next to the type they describe.
- **Validate external input at the boundary and fail loudly.** Files, CSV rows and API payloads are
  checked where they enter, and the error names where the problem is (file, line, field). Reject what
  the parser can't handle instead of parsing it wrong.
- **Names say what a thing is.** When two imports collide, rename the one you alias to a descriptive
  name (`pgClient`), not a vague prefix (`rawSql`).
- **Side effects that report success run after the commit**, not inside the transaction.
- **Drizzle raw SQL skips `casing`.** Inside `sql`/`sql.raw` (e.g. `excluded.<column>` in
  `onConflictDoUpdate`), column names are not converted to snake_case. Derive them from the table's
  typed keys, never as hand-written strings.

## Adding a feature

1. `domain`: add the types and the rule (a pure function), with its unit test.
2. `domain`: declare the interface for any I/O the use case needs.
3. `application`: write the use case.
4. `infrastructure`: implement the interface. A new table goes in `<module>.schema.ts` and is
   re-exported from `shared/infrastructure/database/schema.ts`.
5. `interfaces/http`: add the request schema and the route.
6. Wire it in `<module>.module.ts`. A new module is also mounted in `app.ts`.
