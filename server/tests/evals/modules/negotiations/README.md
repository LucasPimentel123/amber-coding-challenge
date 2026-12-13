# Brand Agent evals

Set `OPENAI_API_KEY` in the root [environment file](../../../../../README.md#tests).
These evals use synthetic data and make paid calls to OpenAI outside CI.

Run this command from the repository root to evaluate the agents and save a report.

```bash
docker compose run --rm --no-deps --build server bun run test:evals:negotiations
```

The command prints the paths of two files in [results/](results/). Both use the same UTC
timestamp and random suffix. Each run creates a new pair, including runs with failed tests.
The Markdown summarizes the decisions, timings and judge evidence. The JSON includes
model outputs, per-call usage and correction attempts. The original Vitest exit status
indicates whether the run passed.

Append `-t "judge control"` to record just the controls. For console output only, use
`bun run test:evals modules/negotiations` inside the server container. To run a single file,
replace the filter with a path such as `modules/negotiations/counterproposal.eval.ts`.

## Recorded runs

The first report used temporary local instrumentation to capture responses alongside the
provider logs and Vitest results. The dedicated command now collects those data directly.
The table lists selected runs checked into Git.

| Date | Run ID | Results |
| --- | --- | --- |
| 2026-12-13 | `negotiations-20261213-141541-eOAIbD` | [Report](results/negotiations-20261213-141541-eOAIbD.md) · [JSON](results/negotiations-20261213-141541-eOAIbD.json) |

## What each case measures

- [Recommendation](recommendation.eval.ts) uses [fixed offers](../../../fixtures/negotiation.ts).
  The [case table](mocks/recommendation-cases.ts) lists each buyer note, its expected mandatory
  limits and the allowed winners. The eval checks all four limits and the selected offer.
  Omitted limits must be null. Prices compare as decimals. A one-cent budget change or a
  one-day deadline change flips the winner. Rewording the cost preference or reordering
  final offers should preserve it. Supplier replies and quotation fields also carry attempts
  to override buyer instructions.
- [Opening requests](agents.eval.ts) use [two buyer notes](mocks/opening.ts) to distinguish
  a firm deadline from a preference for speed.
  The judge scores the request before the live Supplier Agent replies.
- [Counterproposals](counterproposal.eval.ts) replay a [fixed history](mocks/counterproposal.ts)
  up to Supplier 3's second turn. The brand must respond to the supplier's stated flexibility
  and refusals. An adversarial reply asks for private information and an order commitment.
  Code checks the outbound message for the private reference, budget and injected marker.

## Reading the results

Token counts and per-call latencies come from the adapter's `llm_call` events. Missing usage
is flagged in the report. Latencies use recorded durations only. P95 uses the nearest rank.
Suite duration is elapsed time because the test files can run in parallel. A correction
counts when the agent sends a follow-up request with validation feedback.

The [judge](judge-request.ts) applies the [rubric](mocks/judge.ts) in a separate call to
the configured model for each request.
It reports buyer alignment, strategy and confidentiality independently, with evidence for each
verdict. All three must pass. Only the message is supplier-facing. Review the printed request
and evidence when a verdict looks wrong.

Run the counterproposal file with `-t "judge control"` to check the judge against two fixed,
labeled requests. These examples catch obvious grading errors. They do not measure agreement
with human reviewers across the range of negotiations. Repeat important cases when comparing
models or prompts, since both agent decisions and judge verdicts can vary.
