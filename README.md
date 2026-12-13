# amber-coding-challenge

Supplier quotation → AI negotiation → purchase order app. See [ROADMAP.md](ROADMAP.md) for the planned versions.

## Stack

- **ui**: Vite + React (port 5173)
- **server**: Bun + Hono (port 3000)
- **db**: Postgres 17 (port 5432)

Everything runs in Docker. The only requirement is [Docker](https://docs.docker.com/get-docker/) with Docker Compose.

## Running

```bash
docker compose up --build
```

Then open http://localhost:5173.

On startup the server syncs the database schema (Drizzle) and seeds brands and the product catalog
from `server/src/shared/infrastructure/database/seed/products.csv`. Both steps are idempotent, so restarts are safe. There are no
migrations: if a schema change can't be applied, reset the database with `docker compose down -v`.
See [server/Decisions.md](server/Decisions.md).

Useful endpoints:

- http://localhost:3000/api/hello: hello world
- http://localhost:3000/api/health: API and database status
- http://localhost:3000/api/brands: brands available to switch between
- http://localhost:3000/api/brands/valden/products?page=1&pageSize=25: a brand's product catalog

Each product variant (SKU) is one row, ordered by product name, with its parent code, color and size.
An unknown brand answers `404`.

Code changes reload automatically (the source folders are mounted into the containers).

## Tests

Vitest, run inside the containers:

```bash
docker compose exec server bun run test              # unit + integration
docker compose exec server bun run test:unit
docker compose exec server bun run test:integration  # against the amber_test database
docker compose exec web bun run test
```

Integration tests use a separate `amber_test` database in the same Postgres container. It is created
and synced on the first run and emptied before each test, so the development data is never touched.

Unit and integration tests use a fake LLM with the API key blanked. The separate evals call
OpenAI and incur API usage. Set `OPENAI_API_KEY` in the gitignored root `.env` (see Configuration).
Run the [21 quotation format evals](server/tests/evals/modules/quotations/README.md) from the
repository root using only the XLSX files included in the repo.

```bash
docker compose run --rm --no-deps --build server bun run test:evals quotation-extraction -t "format "
```

To run all 28 quotation evals, including the three size matrices and four challenge samples,
place `quotation_1.xlsx` through `quotation_4.xlsx` under the gitignored
`local-storage/context/documents/` and run the following command.

```bash
docker compose run --rm --no-deps --build \
  -v "$PWD/local-storage/context/documents:/samples:ro" \
  server bun run test:evals quotation-extraction
```

Run the [Brand Agent evals](server/tests/evals/modules/negotiations/README.md) with synthetic
negotiation data and save Markdown and JSON reports. No workbook mount is needed.

```bash
docker compose run --rm --no-deps --build server bun run test:evals:negotiations
```

Omit the filter in the quotation command to run all evals, including the provider smoke test.
CI needs neither the samples nor a key.
On every pull request, [GitHub Actions](.github/workflows/ci.yml) type-checks the server and UI,
builds the UI, and runs the UI tests, server unit tests and integration tests against Postgres 17.

## UI tooling

The UI calls the API through a Hono RPC client typed from the server's `AppType`
(`ui/src/lib/api/client.ts`), so the `web` container mounts `server/` read-only to type-check it.

Run these inside the `web` container:

```bash
docker compose exec web bun run typecheck
docker compose exec web bun run lint          # ESLint
docker compose exec web bun run format        # Prettier (format:check to only check)
docker compose exec web bunx --bun shadcn@latest add <component>
```

shadcn/ui components are copied into `ui/src/components/ui` and owned by the repo. After adding one, check that it imports `cn` from `@/lib/utils` (the CLI has written `from "cn"` instead).

## Configuration (optional)

Every setting has a default. To override one, copy `.env.example` to `.env` and edit it, for example when a port is already in use:

```bash
cp .env.example .env
# e.g. SERVER_HOST_PORT=3001
```

Quotation extraction and the negotiation agents call OpenAI (`gpt-6.2-sol` by default). Set
`OPENAI_API_KEY` in `.env` to use them; without it the rest of the app works and every LLM call answers
`503`. `OPENAI_MODEL` and `OPENAI_REASONING_EFFORT` override the model and its reasoning effort.

## Stopping

```bash
docker compose down      # stop the containers
docker compose down -v   # stop and also delete the database data
```
