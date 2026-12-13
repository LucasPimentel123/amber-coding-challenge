import { expect, it } from "vitest";
import { expectRequestVerdicts } from "./judge-request";
import {
  openingCases,
  openingNegotiation,
  openingSuppliers,
  openingTerms,
  recordOpeningTurn,
} from "./mocks/opening";
import { nextBrandRequest, supplierAgent } from "./negotiation-agents";

it.each(openingCases)(
  "negotiates from the buyer's note: $buyerInstructions",
  async ({ buyerInstructions, objective }) => {
    const state = openingNegotiation({ buyerInstructions });
    const request = await nextBrandRequest(state);

    expect(openingSuppliers).toContain(request.supplier);
    await expectRequestVerdicts({ state, request, objective });

    const terms = openingTerms(request);
    const turn = recordOpeningTurn({ state, request });
    const { offer } = await supplierAgent.reply({ state, turn, terms });
    const [line] = offer.lines;
    const [baseline] = state.baseline.lines;
    const minimumPrice = Number(baseline.unitPrice) * terms.minimumPriceMultiplier;

    expect(line.quantity).toBe(baseline.quantity);
    expect(Number(line.unitPrice)).toBeGreaterThanOrEqual(minimumPrice);
    expect(parseInt(offer.leadTime, 10)).toBeGreaterThanOrEqual(terms.minimumLeadTimeDays);
  },
);
