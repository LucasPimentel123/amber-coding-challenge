import { expect, it } from "vitest";
import {
  compareOffers,
  validateRecommendation,
  type Recommendation,
} from "../../../../../../src/modules/negotiations/domain/rules/recommendation";
import { closedRounds } from "../../../../../fixtures/negotiation";

const buyerInstructions = "Delivery within 30 days. Max $10500. Minimum rating 4.0.";
const state = closedRounds({ buyerInstructions });
const offers = compareOffers(state);
const limits = {
  maxLeadTimeDays: { value: 30, source: "within 30 days" },
  maxTotalPrice: { value: "10500", source: "Max $10500" },
  maxUpfrontPaymentPercent: { value: 40, source: "At most 40% upfront" },
  minQualityRating: { value: 4, source: "Minimum rating 4.0" },
};

function proposal(recommendedOfferId: string | null): Recommendation {
  return {
    mandatoryConstraints: { ...limits, maxUpfrontPaymentPercent: null },
    recommendedOfferId,
    justification: "Supplier 3 meets both the deadline and the budget.",
    alternatives: ["s1-r2", "s2-r2", "s3-r2", "s4-r2"]
      .filter((id) => id !== recommendedOfferId)
      .map((offerId) => ({ offerId, explanation: "Excluded." })),
  };
}

it("compares equivalent totals only and preserves the earlier capacity exclusion", () => {
  expect(offers.map((item) => item.differenceFromBaseline)).toEqual([
    null,
    null,
    null,
    "-1000",
    null,
    "500",
    "3000",
  ]);
  expect(offers[0].ineligibilityReasons).toEqual(["insufficient_capacity", "superseded"]);
  expect(offers[1].ineligibilityReasons).toEqual(["superseded"]);
  expect(offers[3].upfrontPercent).toBe(33);
});

it("rejects different currencies, different baskets and stale full offers at reduced capacity", () => {
  const changed = closedRounds({ buyerInstructions });
  for (const { supplier, round, reply } of changed.turns) {
    if (!reply || round !== 2) continue;
    if (supplier === 1) reply.offer.currency = "EUR";
    if (supplier === 2) {
      reply.offer.lines = changed.baseline.lines;
      reply.offer.ineligibilityReasons = [];
    }
    if (supplier === 3) reply.offer.lines[0].productVariantId = "different";
  }
  const final = compareOffers(changed).filter((item) => item.latest);
  expect(final.map((item) => item.ineligibilityReasons)).toEqual([
    ["currency_mismatch"],
    ["insufficient_capacity"],
    ["incomplete_basket"],
    [],
  ]);
});

it.each(["s1-r2", "s2-r2", "s3-r1", "s4-r2", "outside-this-negotiation", null])(
  "rejects an invalid choice of %s when only the latest full, on-time offer qualifies",
  (id) => {
    const result = validateRecommendation({
      recommendation: proposal(id),
      offers,
      buyerInstructions,
    });
    expect(result).toMatchObject({ error: expect.stringContaining("s3-r2") });
  },
);

it("accepts an eligible offer exactly at the budget and quality limits", () => {
  const recommendation = proposal("s3-r2");
  expect(validateRecommendation({ recommendation, offers, buyerInstructions })).toMatchObject({
    recommendation,
  });
});

it("keeps independent exclusions and allows no award only when no supplier qualifies", () => {
  const recommendation = { ...proposal(null), mandatoryConstraints: limits };
  const result = validateRecommendation({
    recommendation,
    offers,
    buyerInstructions: buyerInstructions + " At most 40% upfront.",
  });
  expect(result).toMatchObject({
    assessments: expect.arrayContaining([
      { offerId: "s1-r2", ineligibilityReasons: ["deadline_not_met"] },
      { offerId: "s2-r2", ineligibilityReasons: ["insufficient_capacity"] },
      { offerId: "s3-r2", ineligibilityReasons: ["upfront_payment_too_high"] },
      { offerId: "s4-r2", ineligibilityReasons: ["over_budget"] },
    ]),
  });
});

it("enforces the exact budget and quality floor and rejects unknown deposits under a cap", () => {
  const mandatoryConstraints = {
    ...limits,
    maxTotalPrice: { value: "10499.99", source: "Max $10499.99" },
    minQualityRating: { value: 4.5, source: "Minimum rating 4.5" },
  };
  const result = validateRecommendation({
    recommendation: { ...proposal(null), mandatoryConstraints },
    offers: offers.map((offer) => ({ ...offer, upfrontPercent: null })),
    buyerInstructions:
      "Delivery within 30 days. Max $10499.99. At most 40% upfront. Minimum rating 4.5.",
  });
  expect(result).toMatchObject({
    assessments: expect.arrayContaining([
      {
        offerId: "s3-r2",
        ineligibilityReasons: ["over_budget", "unknown_upfront_payment", "quality_too_low"],
      },
    ]),
  });
});

it("rejects unsourced limits and duplicate alternative explanations", () => {
  const recommendation = proposal("s3-r2");
  expect(
    validateRecommendation({ recommendation, offers, buyerInstructions: null }),
  ).toHaveProperty("error");
  recommendation.alternatives[1] = recommendation.alternatives[0];
  expect(validateRecommendation({ recommendation, offers, buyerInstructions })).toHaveProperty(
    "error",
  );
});
