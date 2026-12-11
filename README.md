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

Code changes reload automatically (the source folders are mounted into the containers).

## Configuration (optional)

Every setting has a default. To override one, copy `.env.example` to `.env` and edit it, for example when a port is already in use:

```bash
cp .env.example .env
# e.g. SERVER_HOST_PORT=3001
```

## Stopping

```bash
docker compose down      # stop the containers
docker compose down -v   # stop and also delete the database data
```
