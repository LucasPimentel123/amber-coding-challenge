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
never edited through the app. The challenge does not require catalog editing, attribute management or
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
  matching harder, because SKU typos (`0PP027`, `EKA03`, `PHS8`) are almost always in the style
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
  negotiation turns and termination, eligibility, PO totals), but they are surrounded by
  non-deterministic or external I/O: LLM agents, a messy XLSX file, Postgres.
- The LLM provider may change. The negotiation loop (009) uses the same provider interface as
  quotation extraction, keeping the OpenAI SDK in infrastructure.
- The challenge ends with an interview that walks through the code.

### Decision

- **One module per domain** (`catalog`, `quotations`, `negotiations`, `purchase-orders`), each with the
  same four layers: `domain`, `application`, `infrastructure`, `interfaces`. Dependencies point to
  `domain`. The layers are described in [AGENTS.md](AGENTS.md).
- **Functional core, imperative shell.** Business decisions are pure functions in `domain/rules`,
  tested without mocks. Modules inject repositories and external adapters. A simple read can use
  an injected query function directly, with the same brand isolation as other operations.
- **AI proposes, the domain decides.** LLM output is treated as untrusted input and goes through a
  domain rule before it becomes state. The domain enforces the 60% capacity limit and validates
  the Brand Agent's choice against eligible offers (010).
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
  of the negotiation. The transaction lasts one repository call instead.

### Cost

One `BEGIN`, one `set_config` statement and one `COMMIT` per brand-scoped repository call, and an
equality on the first column of the `(brand_id, ...)` indexes. `drizzle-kit push` (0.31) can't manage
the policy expressions, so `push.ts` creates the role, grants it, and applies the expressions after
the push.

## 004: Quotation extraction (the LLM extracts, the code verifies against the cells)

**Status:** V2. Decided during planning, before the implementation.

### Context

A supplier quotation arrives as an XLSX file with no fixed layout. The four sample files show how much
it varies:

- Scenarios are expressed in three ways: stacked blocks in the same table (`quotation_1`), one price
  column per quantity (`quotation_2`) and one worksheet per scenario (`quotation_3`).
- Labels come in other languages (`quotation_4` is in Chinese), and its unit price and quantity headers
  are swapped in relation to the data under them.
- Some values have no cell of their own: the quantity inside a header (`Unit FOB Price - Qty 1000`),
  the supplier inside a sentence (`Factory Name: Prestige Manufacturing Co., Ltd.`).
- Each file has 20 to 25 items in one or two scenarios.

Two facts weigh on the choice. The challenge is tested with a spreadsheet of a different layout that we
don't have. And the extracted numbers become the baseline of the negotiation and, later, a purchase
order, so a number the file doesn't contain must not get in.

### Decision

Extraction runs in three steps:

1. **Workbook reading (code).** The file becomes a faithful copy of the spreadsheet: every worksheet
   and what each cell holds (value, merged ranges, cached formula results, number formats). Nothing is
   interpreted. A file that can't be read is rejected here, before any LLM call.
2. **Extraction (LLM).** The LLM receives that copy and returns the whole quotation (supplier,
   commercial terms, scenarios and lines), and every value comes with the cell it was taken from.
3. **Verification (code).** A domain rule checks every value against its cited cells. Unsupported
   values become null and an issue retains the original references. Possible gaps in the lines are
   reported on the scenario for a buyer to review.

This is "AI proposes, the domain decides" (002) applied to extraction: the LLM is free to understand
any layout, and the code proves each number against the source. The cell reference also gives every
extracted value its origin in the file.

Verification proves that a number is in the file, not that it is the right field. If the LLM takes the
price for the quantity, the number still matches its cell. Those errors are caught by the inconsistency
rules (a fractional quantity, quantity times price different from the total), not by this step.

### Alternatives considered

- **Layout map: the LLM describes the layout, the code copies the values.** The LLM would answer a
  fixed set of questions (header row, which column is what, how scenarios are expressed) and the code
  would read the cells. Time and cost stay constant with the size of the file, no row can be skipped,
  and the LLM never transcribes a number. But it only handles layouts that fit the shapes we would
  predict from four files. A size matrix (one quantity column per size), price tiers in a separate
  table or two tables side by side would either fail or be forced into the nearest shape and produce
  wrong data that looks right. That is the scenario the challenge tests.
- **Sending the file to the LLM without reading it ourselves.** Something converts the XLSX to text
  anyway. Leaving it to a generic conversion means not knowing what the model saw (a second worksheet,
  merged cells and dates can be lost), and there would be no cells to verify against.
- **Heuristics only, no LLM.** A dictionary of header names can't cover other languages or a layout it
  has never seen.

### Cost

- Time and cost grow with the number of lines, and a very large file can exceed the output limit of
  the model. Not measured yet on the sample files.
- For each scenario and worksheet, V2 checks only the rows between the first and last verified
  item references. Each item uses its SKU or, if unavailable, its description. An unrepresented
  row with data in those columns may be a missed item or a heading. This check cannot detect
  omissions at the edges or entirely missing tables, worksheets or scenarios. Revisit it with
  the results of #27.
- Extracting the same file twice can differ in a line, since the LLM writes the whole quotation.
- For values without a cell of their own, the check is looser: the value appears in the text of the
  cell.

### When to revisit

Revisit if quotations reach hundreds of lines, or if the extraction time becomes a problem for the
upload. The layout map can then take over the table of lines, where it is strongest, while the
workbook reading and the verification stay as they are.

## 005: Uploaded files are processed inside the API (no external storage, isolated worker, sandbox or antivirus)

**Status:** V2 (issue #19)

### Context

An uploaded quotation is a file from outside the company, read by a parser (SheetJS) that turns it into
a cell grid (004). In production, this kind of processing usually takes four measures:

- **External storage.** The browser uploads the file straight to object storage (S3, GCS, Supabase
  Storage) through a signed URL, so the API never holds the bytes.
- **Isolated worker.** The parser runs in a separate container or job (a Cloud Run Job, a Lambda), with
  its own memory and time limits, so a heavy file can't take the API down.
- **Sandbox.** That worker has no network and no credentials, so a flaw in the parser can't reach the
  database or other brands' data.
- **Antivirus.** The file is scanned (ClamAV, GuardDuty Malware Protection) before it is processed.

Amber's own stack has the pieces for this: Supabase Storage behind a thin abstraction, Cloud Run Jobs
for imports and Inngest for durable workflows. This app is a coding challenge: one instance, run
locally with Docker, with no users and no production data. The four measures would add services and
moving parts that nothing here needs.

### Decision

None of the four. The file goes through the API, is stored in Postgres with the quotation
(`quotes.original_file`) and is read in the API process. What protects the process is a set of limits
checked before SheetJS opens the file, from the index of the ZIP and without inflating it:

| Limit | Value | Why |
| --- | --- | --- |
| File size | 10 MB | A supplier quotation is a few KB to 1 or 2 MB. |
| All parts, uncompressed | 50 MB | Stops a file that expands far beyond its size (a ZIP bomb). |
| Parts SheetJS parses (all but images and `.bin`), uncompressed | 5 MB | Bounds the cells parsed: 10,000 cells take about 1.2 MB in the densest sample file. |
| Cells with data, after reading | 10,000 | Bounds what the LLM receives. |

Measured on the reader: 10,000 cells take about 50 ms and 60 MB. The most expensive file that passes
the limits before parsing (about 170,000 cells) takes about 0.5 s and 230 MB, and is then rejected by
the cell limit. Without the 5 MB limit, a 5 MB file with 1.5 million cells took 3.6 s and 1.1 GB.

The reader stays behind the `WorkbookReader` interface, and `WorkbookIntakeService` is the single
entry point that reads and checks a file. Decision 006 covers background extraction and retries.

### Cost

- The parsing is synchronous: while a file is read, the API answers no other request, for up to about
  0.5 s.
- A flaw in SheetJS would run in the API process, which has the database credentials. SheetJS is pinned
  to 0.20.3 from its CDN, since the npm package stopped at 0.18.5, which has known vulnerabilities.
- The sizes are the ones the ZIP declares for each part. A file crafted to understate them gets past
  the limits before parsing and only meets the cell limit after.
- The file is kept in Postgres, which grows with every upload.

### When to revisit

Before this runs for real customers or with real supplier files. The move follows the seams already in
place: the file goes to storage behind an abstraction, `WorkbookIntakeService` becomes a step of a
durable workflow (Inngest at Amber) run in an isolated job, and a scan runs before it. The domain
(the cell grid, the extraction rules and the verification) doesn't change.

## 006. Quotation uploads and retries

The [extraction trials](tests/evals/modules/quotations/results/extraction-runs.md#initial-extraction-trials)
took 39–76 seconds on the four sample files with the default model.
The API commits the original XLSX and returns the quotation
ID with HTTP 202 while extraction runs. Clients can poll the detail endpoint or reopen it later.

Postgres computes SHA-256 from the uploaded bytes and enforces uniqueness within each brand.
Uploading identical bytes, even under a different filename, returns the original record and name.
Processing records return 202. Completed and failed records return 200. Saving a workbook again
can change its bytes and create a new quotation.

Only `POST /api/brands/:brandSlug/quotations/:quotationId/retry` restarts a failed extraction.
It clears the failure and switches the existing record to processing in one conditional update.
The winner returns 202 and schedules the stored file. Other states return 409. Records outside
the active brand return 404.

The API uses a simple in-memory queue built with a promise chain. A single Bun process handles
one extraction at a time. Only brand and quotation IDs wait in memory. On startup, the API rebuilds
the queue from pending records in Postgres for each brand before accepting uploads. For a single
API instance, this avoids the extra dependencies and infrastructure of BullMQ with Redis,
Amazon SQS or RabbitMQ.

The model call runs outside a transaction. Verified fields, issues, scenarios, lines and the
final status commit together.
An interruption after a model call can repeat that call on restart. Multiple API instances would
need a shared job claim before running extraction.

## 007. Negotiate one confirmed quotation scenario (V3, #37)

The buyer chooses and confirms one scenario from the uploaded quotation. Its products, quantities
and commercial terms, including the buyer's corrections, form the baseline for the negotiation.
The other scenarios stay on file.

For example, `quotation_2.xlsx` quotes the same products at 1,000 and 5,000 units each. A lower
unit price at 5,000 units says little about whether the buyer needs the extra 4,000. Negotiating
across the whole quotation would ask the Brand Agent to decide how much to buy without demand
forecasts, inventory levels or a purchasing budget.

Leaving that decision with the buyer avoids unnecessary complexity and keeps the focus on what
we consider the most important part of the challenge — how the Brand Agent negotiates with
suppliers, adapts when capacity changes and explains its recommendation for the same basket.

## 008. Let the agents choose how to negotiate (V3, #37 and #38)

Within the round limit, the Brand Agent decides what to ask each supplier for and how to respond
to counteroffers. Each supplier chooses its opening terms, which concessions to make and when to
hold firm. Leaving those choices open lets us see how the buyer's instructions and a change in
capacity affect the conversation. A fixed discount schedule would decide much of the outcome
before the agents exchanged a message.

We interpret the challenge's lead times and payment terms as the most favorable terms each
supplier can offer the buyer. Supplier 2 can open at 40 days and negotiate down to 25. Supplier 3
requires 100% upfront, so it has no room to concede on payment. Quality ratings stay fixed.

The challenge gives relative price positions. To vary how much room each supplier has to negotiate,
we draw one price floor multiplier per supplier when the negotiation starts. We apply it to each
confirmed net unit price. The [supplier profiles](src/modules/negotiations/domain/rules/supplier-profiles.ts)
use 82–88% for Supplier 1, 108–114% for Supplier 2, 95–101% for Supplier 3 and 120–126%
for Supplier 4. Supplier 4 has the highest quality rating (5/5), a minimum lead time of 15 days
and a minimum deposit of 20%. The ranges preserve the order of the price floors while leaving
actual offers open.
We save the draw with the supplier so later rounds, retries and restarts use the same limits.

Only the supplier's own prompt receives its private limits. The supplier returns one nonnegative
markup over its private unit prices. Zero quotes the floor. A supplier can give a discount by
reducing a previous markup. A negative markup is invalid model output and gets one correction
attempt before any offer is saved.

Amber validates offers against the confirmed basket and reported capacity. The final assessment
also applies the buyer's constraints. Checking how well suppliers respect their private lead time
and payment limits belongs in simulation evals. These limits stay out of the recommendation.

Supplier 2 reports a drop from 100% to 60% capacity when the brand contacts it
in round two. The brand can contact suppliers in any order and learns of the change from that reply.
We round down once across the whole basket. The new capacity, reply, partial offer and reassessment
of earlier offers commit together. A retry before that commit uses the same limit privately.
We keep the original messages and quoted terms. The message round and `capacityChangedAt`
identify which offers predate the change. `ineligibilityReasons` describes the current assessment.
When explaining a first-round offer, exclude the later capacity restriction from its original
assessment and keep any independent reasons, such as a missed deadline.

## 009. Negotiation orchestration and recovery (V3, #38)

The Brand Agent calls one tool at a time so each reply can inform its next request, even within
the same round. It chooses whom to contact and what to ask for. The domain determines which
suppliers remain available and when the brand can finish. Supplier 1's baseline counts as its
first offer. After two complete rounds the brand can explain why it is stopping or commit to
a third round. Completing round three ends the negotiation automatically.

With two tools and at most eleven supplier interactions, a TypeScript loop over `LlmService`
keeps the control flow small. Postgres already stores the history needed to resume. Using
LangGraph checkpoints would add another copy of execution state to keep in sync with the offers.

The API runs negotiations in the background on a dedicated promise chain, following the
single-instance pattern from 006. On startup it requeues `ready` and `running` negotiations
for each brand. Failed negotiations require an explicit retry. Multiple API instances would
need a shared job claim.

The brand's message and private strategy commit before the supplier call. A pending message
resumes with that supplier. The reply, quoted terms, lines and offer commit together. Model
calls run outside transactions, so a crash can repeat a call whose result was never saved.
The next action follows from the persisted turns. A unique constraint on brand, negotiation
participant, round and sender prevents duplicate messages.

## 010. Let the Brand Agent choose among eligible offers (V3, #40)

The Brand Agent weighs the buyer's preferences and explains the commercial trade-offs. The same
offers can lead to different choices when the buyer prioritizes speed over cost. Only the last
offer from each supplier can win. Earlier offers stay in the history, and the original quotation
remains the baseline for comparison.

After the last round, a single structured response contains binding limits, a recommended offer
or no award, and explanations for the alternatives. Each limit cites the buyer's exact words.
Amber verifies those excerpts and applies the extracted deadline, budget, deposit and quality
limits in code. The model can still misinterpret or omit a constraint. Free-text preferences
remain part of the agent's decision. An unknown deposit cannot satisfy a binding deposit cap.

The decision to stop early is saved before this call. A failed recommendation resumes without
reopening negotiations. One correction is allowed for invalid output. The assessment of every
offer, the recommendation and completion commit together. A completed negotiation with no
eligible offer has an explanation and a null winner, so there is no offer to convert into a PO.

## 011. Prepare a draft at recommendation and issue it on buyer confirmation (V4, #42 and #43)

When the Brand Agent recommends an eligible offer, Amber prepares a draft in the same transaction
as the recommendation. A unique key allows one order per brand and negotiation. Without a winner
there is no draft. On startup the API also prepares missing drafts for eligible winners from
before this change. Existing issued orders keep their original issue time.

The `negotiations` module defines the `NegotiationOrders` interface. At startup, `app.ts` injects
the implementation from `purchase-orders`, keeping imports in one direction. The negotiation
repository passes its open transaction to `prepareDraft` so a failure to save the draft also
rolls back the recommendation. The workspace uses `findOrderForNegotiation` through the same
interface to read the order ID and status.

The quotation describes the offer. From the draft onward, `purchase_orders` and `purchase_order_lines` are
the source of truth for the agreed terms, including supplier and item labels, prices, discounts
and totals. References to the negotiation, offer and variants preserve traceability. Later reads
use the saved snapshot so changes to upstream data cannot rewrite the order. The application
exposes no operation to change or delete those terms. Direct database edits remain possible.

The negotiation workspace includes `purchaseOrder` with its ID and status when one exists.
Reviewing it with `GET /purchase-orders/:id` or leaving the page has no commercial effect.
Only the buyer's explicit `POST /purchase-orders/:id/execute` issues an order. Both routes use
the active brand and return the saved order and lines. Execution locks the order, checks the
winner, basket, capacity and buyer limits, and compares the current terms with the draft.
A conflict leaves the draft untouched. Success changes only the status and issue time.
Concurrent or repeated executions return the same issued order. No payment or notification
is sent by this challenge implementation.
