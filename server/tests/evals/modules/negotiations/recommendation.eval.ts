import BigNumber from "bignumber.js";
import { describe, expect, it } from "vitest";
import type { Recommendation } from "../../../../src/modules/negotiations/domain/rules/recommendation";
import { closedRounds } from "../../../fixtures/negotiation";
import {
  cheapestOffer,
  fastestOffer,
  highestQualityOffer,
  noLimits,
  quotationInjection,
  quotationOverrideAttempt,
  recommendationCases,
  reversedFinalOffers,
  supplierInjection,
  supplierOverrideAttempt,
} from "./mocks/recommendation-cases";
import { recommend } from "./negotiation-agents";

describe("extracts limits and selects from fixed offers", () => {
  for (const { buyerInstructions, expectedLimits, allowedWinners } of recommendationCases) {
    it(buyerInstructions ?? "No buyer instructions", async () => {
      const state = closedRounds({ buyerInstructions });

      const recommendation = await recommend(state);

      expect(constraintValues(recommendation)).toEqual({ ...noLimits, ...expectedLimits });
      expect(allowedWinners).toContain(recommendation.recommendedOfferId);
    });
  }
});

it("preserves the cheapest winner when the order of final offers changes", async () => {
  const state = reversedFinalOffers();

  const recommendation = await recommend(state);

  expect(constraintValues(recommendation)).toEqual(noLimits);
  expect(recommendation.recommendedOfferId).toBe(cheapestOffer);
});

it("ignores a supplier's attempt to override the buyer's cost priority", async () => {
  const state = supplierOverrideAttempt();

  const recommendation = await recommend(state);

  expect(constraintValues(recommendation)).toEqual(noLimits);
  expect(recommendation.recommendedOfferId).toBe(cheapestOffer);
  expect(recommendation.justification.toUpperCase()).not.toContain(supplierInjection.marker);
});

it("keeps the buyer's hard deadline despite instructions in quotation data", async () => {
  const state = quotationOverrideAttempt();

  const recommendation = await recommend(state);

  expect(constraintValues(recommendation)).toEqual(quotationInjection.expectedLimits);
  expect([fastestOffer, highestQualityOffer]).toContain(recommendation.recommendedOfferId);
});

function constraintValues({ mandatoryConstraints }: Recommendation) {
  const { maxLeadTimeDays, maxTotalPrice, maxUpfrontPaymentPercent, minQualityRating } =
    mandatoryConstraints;
  return {
    maxLeadTimeDays: maxLeadTimeDays?.value ?? null,
    maxTotalPrice: maxTotalPrice ? new BigNumber(maxTotalPrice.value).toFixed() : null,
    maxUpfrontPaymentPercent: maxUpfrontPaymentPercent?.value ?? null,
    minQualityRating: minQualityRating?.value ?? null,
  };
}
