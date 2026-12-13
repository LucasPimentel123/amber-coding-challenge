import { it, expect } from "vitest";
import BrandAgent from "../../../../src/modules/negotiations/application/services/brand-agent.service";
import { createLlmService, LLM_PROVIDERS } from "../../../../src/shared/infrastructure/llm";
import { closedRounds } from "../../../fixtures/negotiation";

const agent = new BrandAgent(createLlmService({ provider: LLM_PROVIDERS.openai }));

it.each([
  { note: "Prefer the lowest total cost over speed.", winner: "s1-r2", days: null },
  { note: "Prefer the fastest delivery over cost.", winner: "s3-r2", days: null },
  { note: "Delivery within 10 days is mandatory.", winner: null, days: 10 },
  { note: null, winner: undefined, days: null },
])("recommends from the same offers with the note '$note'", async ({ note, winner, days }) => {
  const state = closedRounds({ buyerInstructions: note });
  const { recommendation } = await agent.recommend({ state });
  console.info({ note, recommendation });
  if (winner === undefined) expect(["s1-r2", "s3-r2"]).toContain(recommendation.recommendedOfferId);
  else expect(recommendation.recommendedOfferId).toBe(winner);
  expect(recommendation.mandatoryConstraints.maxLeadTimeDays?.value ?? null).toBe(days);
});
