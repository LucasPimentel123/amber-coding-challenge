import BigNumber from "bignumber.js";
import * as z from "zod";
import type { Basket, NegotiationState } from "../types/negotiation";
import { INSUFFICIENT_CAPACITY } from "./capacity";

const text = z.string().trim().min(1);

function constraint<T extends z.ZodType>(value: T) {
  return z.object({ value, source: text }).nullable();
}

export const recommendationResponse = z.object({
  mandatoryConstraints: z.object({
    maxLeadTimeDays: constraint(z.number().int().nonnegative()),
    maxTotalPrice: constraint(z.string().regex(/^\d+(?:\.\d+)?$/)),
    maxUpfrontPaymentPercent: constraint(z.number().min(0).max(100)),
    minQualityRating: constraint(z.number().min(0).max(5)),
  }),
  recommendedOfferId: text.nullable(),
  justification: text,
  alternatives: z.array(z.object({ offerId: text, explanation: text })),
});

export type Recommendation = z.infer<typeof recommendationResponse>;
type Constraints = Recommendation["mandatoryConstraints"];
export interface Outcome {
  recommendation: Recommendation;
  assessments: { offerId: string; ineligibilityReasons: string[] }[];
}

function upfrontPercent(terms: string) {
  const value = terms.trim();
  const split = value.match(/^(\d+(?:\.\d+)?)(?:\s*\/\s*\d+(?:\.\d+)?){1,2}$/);
  if (split) return Number(split[1]);
  const deposit = value.match(/^(\d+(?:\.\d+)?)\s*%\s*(?:upfront|up front|deposit|in advance)\b/i);
  if (deposit) return Number(deposit[1]);
  if (/^(?:net\s*\d+|no deposit|on delivery|100% on delivery)$/i.test(value)) return 0;
  return null;
}

function sameBasket({ baseline, offer }: { baseline: Basket; offer: Basket }) {
  if (baseline.lines.length !== offer.lines.length) return false;
  const lines = new Map(offer.lines.map((line) => [line.lineId, line]));
  return baseline.lines.every(({ lineId, productVariantId, quantity }) => {
    const line = lines.get(lineId);
    return line?.productVariantId === productVariantId && line.quantity === quantity;
  });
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
    const reasons = new Set(offer.ineligibilityReasons);
    const latest = round === currentRound;
    if (!latest) reasons.add("superseded");
    if (offer.currency !== baseline.currency) reasons.add("currency_mismatch");
    if (participant.capacityPercent < 100 && latest) reasons.add(INSUFFICIENT_CAPACITY);
    if (!sameBasket({ baseline, offer }) && !reasons.has(INSUFFICIENT_CAPACITY))
      reasons.add("incomplete_basket");
    const leadTime = offer.leadTime.match(/^(\d+) days?$/i);
    return {
      supplier,
      round,
      offerId,
      latest,
      qualityRating: participant.qualityRating,
      currency: offer.currency,
      total: offer.total,
      leadTimeDays: leadTime ? Number(leadTime[1]) : null,
      paymentTerms: offer.paymentTerms,
      upfrontPercent: upfrontPercent(offer.paymentTerms),
      differenceFromBaseline: reasons.size
        ? null
        : new BigNumber(offer.total).minus(baseline.total).toFixed(),
      ineligibilityReasons: [...reasons],
    };
  });
}

type Comparison = ReturnType<typeof compareOffers>[number];

function assess({ offer, constraints }: { offer: Comparison; constraints: Constraints }) {
  const { maxLeadTimeDays, maxTotalPrice, maxUpfrontPaymentPercent, minQualityRating } =
    constraints;
  const reasons = [...offer.ineligibilityReasons];
  if (
    maxLeadTimeDays &&
    (offer.leadTimeDays === null || offer.leadTimeDays > maxLeadTimeDays.value)
  ) {
    reasons.push("deadline_not_met");
  }
  if (maxTotalPrice && new BigNumber(offer.total).gt(maxTotalPrice.value)) {
    reasons.push("over_budget");
  }
  if (maxUpfrontPaymentPercent) {
    if (offer.upfrontPercent === null) reasons.push("unknown_upfront_payment");
    else if (offer.upfrontPercent > maxUpfrontPaymentPercent.value)
      reasons.push("upfront_payment_too_high");
  }
  if (minQualityRating && offer.qualityRating < minQualityRating.value) {
    reasons.push("quality_too_low");
  }
  return { offerId: offer.offerId, ineligibilityReasons: reasons };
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
  const { mandatoryConstraints, recommendedOfferId, alternatives } = recommendation;
  for (const limit of Object.values(mandatoryConstraints)) {
    if (limit && !buyerInstructions?.includes(limit.source)) {
      return { error: "Quote each mandatory constraint verbatim from the buyer note or use null." };
    }
  }
  const assessments = offers.map((offer) => assess({ offer, constraints: mandatoryConstraints }));
  const eligible = assessments
    .filter((item) => !item.ineligibilityReasons.length)
    .map((item) => item.offerId);
  if (recommendedOfferId === null ? eligible.length > 0 : !eligible.includes(recommendedOfferId)) {
    return {
      constraints: mandatoryConstraints,
      error: eligible.length
        ? `Choose one eligible offer: ${eligible.join(", ")}.`
        : "No offer qualifies. Return null and explain the exclusions.",
    };
  }
  const remaining = new Set(
    offers
      .filter((offer) => offer.latest && offer.offerId !== recommendedOfferId)
      .map((offer) => offer.offerId),
  );
  if (!alternatives.every(({ offerId }) => remaining.delete(offerId)) || remaining.size) {
    return {
      constraints: mandatoryConstraints,
      error: "Explain each other final-round offer exactly once, including excluded offers.",
    };
  }
  return { recommendation, assessments };
}
