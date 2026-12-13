import BigNumber from "bignumber.js";
import * as z from "zod";
import type { Basket, NegotiationState, Offer } from "../types/negotiation";
import { INSUFFICIENT_CAPACITY } from "./capacity";

const text = z.string().trim().min(1);

export const recommendationResponse = z.object({
  mandatoryConstraints: z.object({
    maxLeadTimeDays: constraint(z.number().int().nonnegative()),
    // Accept an unsigned price in digits, optionally followed by a decimal point and more digits.
    maxTotalPrice: constraint(z.string().regex(/^\d+(?:\.\d+)?$/)),
    maxUpfrontPaymentPercent: constraint(z.number().min(0).max(100)),
    minQualityRating: constraint(z.number().min(0).max(5)),
  }),
  recommendedOfferId: text.nullable(),
  justification: text,
  alternatives: z.array(z.object({ offerId: text, explanation: text })),
});

function constraint<T extends z.ZodType>(value: T) {
  return z.object({ value, source: text }).nullable();
}

export type Recommendation = z.infer<typeof recommendationResponse>;
type Constraints = Recommendation["mandatoryConstraints"];
type Comparison = ReturnType<typeof compareOffers>[number];

interface ConstraintCheck {
  offer: Comparison;
  constraints: Constraints;
}

export interface Outcome {
  recommendation: Recommendation;
  assessments: { offerId: string; ineligibilityReasons: string[] }[];
}

export function compareOffers({
  baseline,
  suppliers,
  turns,
  currentRound,
}: Pick<NegotiationState, "baseline" | "suppliers" | "turns" | "currentRound">) {
  return turns.map(({ supplier, round, reply }) => {
    const participant = suppliers.find((item) => item.supplier === supplier);
    if (!participant || !reply) throw new Error("Missing participant or offer for recommendation");

    const { offer, offerId } = reply;
    const latest = round === currentRound;
    const ineligibilityReasons = comparisonExclusions({
      baseline,
      offer,
      latest,
      capacityPercent: participant.capacityPercent,
    });

    return {
      supplier,
      round,
      offerId,
      latest,
      qualityRating: participant.qualityRating,
      currency: offer.currency,
      total: offer.total,
      leadTimeDays: parseLeadTimeDays(offer),
      paymentTerms: offer.paymentTerms,
      upfrontPercent: parseUpfrontPercent(offer),
      differenceFromBaseline: ineligibilityReasons.length
        ? null
        : new BigNumber(offer.total).minus(baseline.total).toFixed(),
      ineligibilityReasons,
    };
  });
}

export function validateRecommendation({
  recommendation,
  offers,
  buyerInstructions,
}: {
  recommendation: Recommendation;
  offers: Comparison[];
  buyerInstructions: string | null;
}): Outcome | { error: string; constraints?: Constraints } {
  const { mandatoryConstraints: constraints, recommendedOfferId } = recommendation;
  if (!constraintsQuotedFromBuyer({ constraints, buyerInstructions })) {
    return { error: "Quote each mandatory constraint verbatim from the buyer note or use null." };
  }

  const assessments = offers.map((offer) => assessConstraints({ offer, constraints }));
  const error = selectionError({ assessments, recommendedOfferId });
  if (error) return { constraints, error };

  if (!explainsEveryAlternative({ offers, recommendation })) {
    return {
      constraints,
      error: "Explain each other final-round offer exactly once, including excluded offers.",
    };
  }
  return { recommendation, assessments };
}

function comparisonExclusions({
  baseline,
  offer,
  latest,
  capacityPercent,
}: {
  baseline: Basket;
  offer: Offer;
  latest: boolean;
  capacityPercent: number;
}) {
  const reasons = new Set(offer.ineligibilityReasons);
  if (!latest) reasons.add("superseded");
  if (offer.currency !== baseline.currency) reasons.add("currency_mismatch");
  if (latest && capacityPercent < 100) reasons.add(INSUFFICIENT_CAPACITY);
  if (!reasons.has(INSUFFICIENT_CAPACITY) && !sameBasket({ baseline, offer })) {
    reasons.add("incomplete_basket");
  }
  return [...reasons];
}

function sameBasket({ baseline, offer }: { baseline: Basket; offer: Basket }) {
  if (baseline.lines.length !== offer.lines.length) return false;
  const lines = new Map(offer.lines.map((line) => [line.lineId, line]));
  return baseline.lines.every(({ lineId, productVariantId, quantity }) => {
    const line = lines.get(lineId);
    return line?.productVariantId === productVariantId && line.quantity === quantity;
  });
}

function parseLeadTimeDays({ leadTime }: Offer) {
  // Capture the whole number of days in a complete term such as "1 day" or "30 days".
  const match = leadTime.match(/^(\d+) days?$/i);
  return match ? Number(match[1]) : null;
}

function parseUpfrontPercent({ paymentTerms }: Offer) {
  const terms = paymentTerms.trim();

  // Capture the first percentage in a two- or three-part split such as "40/60" or "33/33/34".
  const split = terms.match(/^(\d+(?:\.\d+)?)(?:\s*\/\s*\d+(?:\.\d+)?){1,2}$/);
  if (split) return Number(split[1]);

  // Capture a leading deposit percentage such as "25.5% upfront", allowing more terms after it.
  const deposit = terms.match(/^(\d+(?:\.\d+)?)\s*%\s*(?:upfront|up front|deposit|in advance)\b/i);
  if (deposit) return Number(deposit[1]);

  // A complete net term, "no deposit" or payment on delivery means nothing is due upfront.
  if (/^(?:net\s*\d+|no deposit|on delivery|100% on delivery)$/i.test(terms)) return 0;
  return null;
}

function constraintsQuotedFromBuyer({
  constraints,
  buyerInstructions,
}: {
  constraints: Constraints;
  buyerInstructions: string | null;
}) {
  return Object.values(constraints).every(
    (limit) => !limit || buyerInstructions?.includes(limit.source),
  );
}

export function assessConstraints({ offer, constraints }: ConstraintCheck) {
  const { maxTotalPrice, minQualityRating } = constraints;
  const reasons = [...offer.ineligibilityReasons];

  if (missesDeadline({ offer, constraints })) reasons.push("deadline_not_met");
  if (maxTotalPrice && new BigNumber(offer.total).gt(maxTotalPrice.value)) {
    reasons.push("over_budget");
  }
  const paymentExclusion = upfrontPaymentExclusion({ offer, constraints });
  if (paymentExclusion) reasons.push(paymentExclusion);
  if (minQualityRating && offer.qualityRating < minQualityRating.value) {
    reasons.push("quality_too_low");
  }
  return { offerId: offer.offerId, ineligibilityReasons: reasons };
}

function missesDeadline({ offer, constraints }: ConstraintCheck) {
  const { maxLeadTimeDays } = constraints;
  if (!maxLeadTimeDays) return false;
  return offer.leadTimeDays === null || offer.leadTimeDays > maxLeadTimeDays.value;
}

function upfrontPaymentExclusion({ offer, constraints }: ConstraintCheck) {
  const { maxUpfrontPaymentPercent } = constraints;
  if (!maxUpfrontPaymentPercent) return;
  if (offer.upfrontPercent === null) return "unknown_upfront_payment";
  if (offer.upfrontPercent > maxUpfrontPaymentPercent.value) return "upfront_payment_too_high";
}

function selectionError({
  assessments,
  recommendedOfferId,
}: {
  assessments: Outcome["assessments"];
  recommendedOfferId: string | null;
}) {
  const eligibleIds = assessments
    .filter(({ ineligibilityReasons }) => ineligibilityReasons.length === 0)
    .map(({ offerId }) => offerId);

  if (eligibleIds.length === 0 && recommendedOfferId === null) return;
  if (eligibleIds.length === 0) return "No offer qualifies. Return null and explain the exclusions.";
  if (recommendedOfferId === null || !eligibleIds.includes(recommendedOfferId)) {
    return `Choose one eligible offer: ${eligibleIds.join(", ")}.`;
  }
}

function explainsEveryAlternative({
  offers,
  recommendation,
}: {
  offers: Comparison[];
  recommendation: Recommendation;
}) {
  const { recommendedOfferId, alternatives } = recommendation;
  const remaining = new Set(
    offers
      .filter((offer) => offer.latest && offer.offerId !== recommendedOfferId)
      .map((offer) => offer.offerId),
  );
  for (const { offerId } of alternatives) {
    if (!remaining.delete(offerId)) return false;
  }
  return remaining.size === 0;
}
