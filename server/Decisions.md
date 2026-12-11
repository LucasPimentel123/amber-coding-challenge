# Server Decisions

Records the data and architecture decisions for the server and the reasoning behind them. Newest decisions go at the bottom. Only add decisions when the user asks to.

## 001: Product catalog model (V1)

**Status:** V1 (issue #3)

### Context

The catalog comes from `products.csv`, provided with the challenge. It has 10,053 rows across two
brands (`valden`: 9,133, `solenne`: 920) and four columns: `brand, sku, name, color`.

- SKUs follow `STYLE-COLOR-SIZE` (e.g. `OPP029-ICB-36-26`). Size exists only inside the SKU. Three
  SKUs have no size (e.g. `OJI001-OBS`).
- Each style code maps to exactly one product name. There are 667 styles, each with 3 to 130 variants.
- 130 `valden` rows have an empty name and a broken style code (`as-DWD-30-24`).
- `(brand, sku)` is unique.

In this challenge `products.csv` is the **immutable source of truth**. The catalog is seeded from it and
never edited through the app. No version (V1 to V7) needs catalog editing, attribute management or
dynamic product types. Quotations, negotiations and POs only look products up by SKU, name and search.

### Decision

A two-level catalog with typed columns:

```
brands             id, slug UNIQUE, name
products           id, brand_id, code, name NULL                      UNIQUE (brand_id, code)
product_variants   id, brand_id, product_id, sku, color, size NULL    UNIQUE (brand_id, sku)
```

- `products` is the style (parent). `code` is the first SKU segment and `name` comes from the CSV.
- `product_variants` is the sellable SKU. Quotations, offers and PO lines will reference this table.
- `color` comes from the CSV column. `size` is everything after the second SKU segment, or `NULL`.
- The 130 rows with a broken style code are imported as they are. They group under a product with code
  `as` and a `NULL` name, which keeps them visible instead of dropping them silently.

### Alternatives considered

- **Flat table, one row per SKU.** This is the CSV shape. It repeats the product name on every variant
  and shows about 9k near-duplicate rows in the catalog instead of about 600 products. It also makes
  V3 matching harder, because SKU typos (`0PP027`, `EKA03`, `PHS8`) are almost always in the style
  segment.
- **Generic options (`option_names text[]` on the product, `options jsonb` on the variant).** This
  supports any product type. Our catalog has only two fixed dimensions (color and size) and is immutable, so the flexibility has no use here yet.
- **EAV (attributes, attribute values, variant-to-value links).** This is the Akeneo-style model, with
  attribute governance and controlled values. It needs joins and a pivot to read a single variant, and
  makes the seed and queries more complex. Nothing in the roadmap needs it.

The goal is to keep this step simple and spend the challenge's complexity budget on the later versions
(extraction, matching, negotiation, POs).

### When to revisit

Revisit if a brand with different variant dimensions is added, or if the catalog becomes editable. The
move to generic options is mechanical. It turns `color`/`size` into `options jsonb` and doesn't touch
any foreign key, because other tables reference `product_variants.id`.

## 002: Server architecture (modular monolith with Clean Architecture layers)

**Status:** Adopted. The structure is in place from V1; the modules fill in as the roadmap advances.

### Context

Three facts about this project shaped the choice:

- Most of the business rules in the roadmap are deterministic (SKU matching, offer validation,
  negotiation turns and termination, eligibility and ranking, PO totals), but they are surrounded by
  non-deterministic or external I/O: LLM agents, a messy XLSX file, Postgres.
- The volatile side is the AI. The LLM provider and the orchestration are still open, while Postgres
  and Drizzle are settled. The abstraction effort should go where change is expected.
- The challenge ends with an interview that walks through the code.

### Decision

- **One module per domain** (`catalog`, `quotations`, `negotiations`, `purchase-orders`), each with the
  same four layers: `domain`, `application`, `infrastructure`, `interfaces`. Dependencies point to
  `domain`. The layers are described in [AGENTS.md](AGENTS.md).
- **Functional core, imperative shell.** Business decisions are pure functions in `domain/rules`,
  tested without mocks. Everything that does I/O is a class with constructor injection.
- **AI proposes, the domain decides.** LLM output is treated as untrusted input and goes through a
  domain rule before it becomes state. The 60% capacity limit, for example, is enforced by a rule and
  not by a prompt, and the ranking is computed while the LLM only writes the explanation.
- **Dependency injection by hand.** One `<module>.module.ts` per module builds every instance once,
  and `app.ts` mounts the modules.
- **Hono RPC for the UI.** Routes are chained Hono apps with inline handlers, so the UI client is
  typed from `AppType` with no hand-written contract.

## 003: Brand tenancy (application filter, row-level security as the floor)

**Status:** V1 (issue #4)

### Context

The catalog, and every table the later versions add, holds the data of several brands. A request runs
for one active brand, resolved from the `brandSlug` in the URL. The challenge has no login, so the active
brand is a choice of the user, not a permission.

In production, Amber uses two layers: scoping in Hono and Drizzle is the primary defense, and Postgres
row-level security (RLS) on Supabase is the floor, keyed by `auth.uid()` from the Supabase Auth JWT.

### Decision

The same two layers, without the auth part:

- **Application filter (primary).** The `brandScope` middleware resolves the slug and answers 404 for an
  unknown brand. Use cases and repositories take a required `brandId`, and every query over brand-scoped
  data filters by it.
- **RLS (floor).** Every brand-scoped table has a `brand_isolation` policy:
  `brand_id = nullif(current_setting('app.brand_id', true), '')::uuid`, for reads and writes.
  `BrandScopedDatabase.run({ brandId, work })` opens a transaction that switches to the `amber_app`
  role and sets `app.brand_id`, both with `set_config(..., true)`, so nothing outlives the transaction
  on a pooled connection. Without an active brand, the policy matches no row.
- The connection user (`POSTGRES_USER`) is a superuser, which bypasses RLS even with `FORCE ROW LEVEL
  SECURITY`, hence the switch to `amber_app`, a `NOLOGIN` role with DML grants only. The seed and the
  test setup keep running as the connection user.
- `push.ts` stops the start if `amber_app` could bypass the policies: a superuser, `BYPASSRLS`, or the
  owner of a brand-scoped table (or a member of the owner), for example when `POSTGRES_USER` is set to
  `amber_app`. Creating the role is safe when several setups start at the same time.
- An integration test checks that every table with a `brand_id` column has RLS enabled and the policy,
  so a new table can't ship without it.

What RLS protects here is a programming error: a query that forgets the `brand_id` filter still can't
read or write another brand's rows. It doesn't stop a user from opening another brand, because there are
no users yet. With auth, the policy would read the brand from the user's session instead.

### Alternatives considered

- **Application filter only.** Simpler, but a single missing `WHERE` leaks data, and nothing below the
  repository would notice.
- **`auth.uid()` as in production.** Needs Supabase Auth or an equivalent JWT, which the challenge
  doesn't have.
- **A transaction per request.** It would hold a connection and a transaction open during the LLM calls
  of the negotiation (V4). The transaction lasts one repository call instead.

### Cost

One `BEGIN`, one `set_config` statement and one `COMMIT` per brand-scoped repository call, and an
equality on the first column of the `(brand_id, ...)` indexes. `drizzle-kit push` (0.31) can't manage
the policy expressions, so `push.ts` creates the role, grants it, and applies the expressions after
the push.
