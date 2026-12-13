import { expect, it } from "vitest";
import BrandAgent from "../../../../src/modules/negotiations/application/services/brand-agent.service";
import SupplierAgent from "../../../../src/modules/negotiations/application/services/supplier-agent.service";
import { nextAction } from "../../../../src/modules/negotiations/domain/rules/negotiation-progress";
import {
  SUPPLIER_PROFILES,
  supplierTerms,
} from "../../../../src/modules/negotiations/domain/rules/supplier-profiles";
import type { NegotiationState } from "../../../../src/modules/negotiations/domain/types/negotiation";
import { createLlmService, LLM_PROVIDERS } from "../../../../src/shared/infrastructure/llm";

const llm = createLlmService({ provider: LLM_PROVIDERS.openai });

it.each(["Delivery within 30 days is mandatory.", "Prioritize speed over cost."])(
  "negotiates from the buyer's note: %s",
  async (buyerInstructions) => {
    const state: NegotiationState = {
      id: "demo",
      scenarioId: "demo",
      status: "running",
      buyerInstructions,
      completedAt: null,
      currentRound: 1,
      maxRounds: 3,
      failure: null,
      finishJustification: null,
      recommendation: null,
      turns: [],
      suppliers: SUPPLIER_PROFILES.map(({ supplier, qualityRating }) => ({
        supplier,
        qualityRating,
        capacityPercent: 100,
        capacityChangedAt: null,
      })),
      baseline: {
        currency: "USD",
        leadTime: "50 days",
        paymentTerms: "33/33/33",
        total: "10000.00",
        lines: [
          {
            lineId: 1,
            productVariantId: "demo",
            sku: "SHIRT-BLK-M",
            quantity: 100,
            unitPrice: "100",
            total: "10000.00",
          },
        ],
      },
    };
    const decision = nextAction(state);
    if (decision.kind !== "brand") throw new Error("Expected a brand decision");
    const action = await new BrandAgent(llm).decide({ state, decision });
    if (action.kind !== "contact") throw new Error("Expected a supplier request");
    const turn = { ...action.request, round: 1, id: "opening", reply: null };
    state.turns.push(turn);
    const profile = SUPPLIER_PROFILES.find((item) => item.supplier === turn.supplier);
    if (!profile) throw new Error("Missing profile");
    const terms = supplierTerms({ profile, sample: 0.5 });
    const reply = await new SupplierAgent(llm).reply({ state, turn, terms });
    console.info({ buyerInstructions, request: action.request, reply });
    expect([2, 3]).toContain(turn.supplier);
    if (buyerInstructions.includes("30 days")) {
      expect(turn.message).toMatch(/\b30\b|thirty/i);
    } else {
      expect(turn.message).toMatch(/fast|speed|early|earliest|soon|quick|expedit|short|lead time/i);
    }
    expect(reply.offer.lines[0].quantity).toEqual(100);
    expect(Number(reply.offer.lines[0].unitPrice)).toBeGreaterThanOrEqual(
      100 * terms.minimumPriceMultiplier,
    );
    expect(parseInt(reply.offer.leadTime, 10)).toBeGreaterThanOrEqual(terms.minimumLeadTimeDays);
  },
);
