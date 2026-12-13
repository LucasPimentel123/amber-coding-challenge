# Amber Coding Challenge

## Stack

| Component | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Backend | Hono, TypeScript, Bun |
| Database | PostgreSQL 17, Drizzle ORM |
| AI | OpenAI |

## How to run

You'll need Docker with Docker Compose. Run these commands from the repository root.

1. Create your local configuration file.

   ```sh
   cp -n .env.example .env
   ```

2. Set `OPENAI_API_KEY` in `.env`. Quotation extraction and supplier negotiations use paid
   OpenAI API calls. You can browse the catalog without a key.

3. Start the app. The server sets up the database and loads the product catalog automatically.

   ```sh
   docker compose up --build
   ```

4. Open http://localhost:5173.

## Tests

With the app running, open another terminal at the repository root. These tests need no API key.

```sh
docker compose exec server bun run test  # Unit and integration tests
docker compose exec web bun run test     # UI tests
```

### AI evals

The [quotation extraction](server/tests/evals/modules/quotations/README.md) and
[negotiation](server/tests/evals/modules/negotiations/README.md) evals require `OPENAI_API_KEY`
and make paid OpenAI calls. All quotation workbooks are included in the repo.

```sh
docker compose exec server bun run test:evals quotation-extraction
docker compose exec server bun run test:evals:negotiations
```
