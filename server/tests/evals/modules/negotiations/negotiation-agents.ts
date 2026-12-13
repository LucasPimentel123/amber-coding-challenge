import BrandAgent from "../../../../src/modules/negotiations/application/services/brand-agent.service";
import SupplierAgent from "../../../../src/modules/negotiations/application/services/supplier-agent.service";
import { nextAction } from "../../../../src/modules/negotiations/domain/rules/negotiation-progress";
import type { NegotiationState } from "../../../../src/modules/negotiations/domain/types/negotiation";
import { createLlmService, LLM_PROVIDERS } from "../../../../src/shared/infrastructure/llm";

const llm = createLlmService({ provider: LLM_PROVIDERS.openai });
export const brandAgent = new BrandAgent(llm);
export const supplierAgent = new SupplierAgent(llm);

export async function nextBrandRequest(state: NegotiationState) {
  const decision = nextAction(state);
  if (decision.kind !== "brand") throw new Error("Expected a brand decision");

  const action = await brandAgent.decide({ state, decision });
  if (action.kind !== "contact") throw new Error("Expected a supplier request");
  return action.request;
}
