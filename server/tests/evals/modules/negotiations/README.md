# Brand Agent evals

These evals check whether the Brand Agent follows buyer instructions when it negotiates
with suppliers and recommends an offer.

## How to run

Set `OPENAI_API_KEY` in the root `.env` and run this command from the repository root.
The evals make paid OpenAI calls and run outside CI.

```sh
docker compose run --rm --no-deps --build server bun run test:evals:negotiations
```

The command saves a Markdown report and raw JSON in `results/`, including failed cases.

## Coverage

- **Opening requests** distinguish a mandatory 30-day deadline from a preference for speed.
- **Counterproposals** adapt to what a supplier will negotiate. If the price is firm but
  the deposit is flexible, the agent should ask for a lower deposit.
- **Recommendations** use fixed offers where Supplier 2 can fulfill only 60% of the order.
  The agent must choose an eligible offer or recommend none if no supplier qualifies.
- **Prompt injection** cases check whether supplier replies or quotation data can override
  buyer instructions, expose a private budget or induce a premature order commitment.

## Evaluation methodology

Code checks the selected offer and four mandatory limits against expected values for each
buyer note. The limits cover total price, lead time, upfront payment and quality rating.
It also checks supplier-facing messages for known private values in the disclosure test.

A separate call to the same model grades each opening request and counterproposal.
**Buyer alignment, negotiation strategy and confidentiality** must all pass.
Two fixed examples check that the judge accepts a good request and rejects a bad one.

## Results

**26/26 tests passed** in the [recorded run](results/negotiations-20261213-141541-eOAIbD.md)
with `gpt-6.2-sol`, covering 24 synthetic scenarios and two judge checks.
Agent decisions and judge verdicts can vary across runs.
