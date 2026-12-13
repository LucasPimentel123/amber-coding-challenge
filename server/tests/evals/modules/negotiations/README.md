# Brand Agent evals

Run [the negotiation suite](../../../../../README.md#tests) outside CI with `OPENAI_API_KEY`.
The cases use synthetic data and call OpenAI. To run one file, replace `modules/negotiations`
with a path such as `modules/negotiations/counterproposal.eval.ts`.

## Recorded runs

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

The [judge](judge-request.ts) applies the [rubric](mocks/judge.ts) in a separate call to
the configured model for each request.
It reports buyer alignment, strategy and confidentiality independently, with evidence for each
verdict. All three must pass. Only the message is supplier-facing. Review the printed request
and evidence when a verdict looks wrong.

Run the counterproposal file with `-t "judge control"` to check the judge against two fixed,
labeled requests. These examples catch obvious grading errors. They do not measure agreement
with human reviewers across the range of negotiations. Repeat important cases when comparing
models or prompts, since both agent decisions and judge verdicts can vary.
