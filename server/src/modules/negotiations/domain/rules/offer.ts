import BigNumber from "bignumber.js";
import * as z from "zod";
import { currencyFractionDigits } from "../../../quotations/domain/rules/currency-digits";
import type { Basket, BasketLine, Offer } from "../types/negotiation";
import { INSUFFICIENT_CAPACITY, type orderCapacity } from "./capacity";

export const UNIT_PRICE_DIGITS = 4;

export const supplierResponse = z.object({
  message: z.string().trim().min(1),
  offer: z.object({
    // Accept an unsigned percentage such as "5" or "2.5" without a percent sign.
    markupPercent: z.string().regex(/^\d+(?:\.\d+)?$/),
    leadTimeDays: z.number().int().positive(),
    paymentTerms: z.string().trim().min(1),
    quantities: z.array(
      z.object({
        lineId: z.number().int(),
        quantity: z.number().int().nonnegative(),
      }),
    ),
  }),
});

export type SupplierResponse = z.infer<typeof supplierResponse>;

interface OfferInput {
  baseline: Basket;
  prices: ReturnType<typeof supplierPrices>;
  capacity: ReturnType<typeof orderCapacity>;
  proposal: SupplierResponse["offer"];
}

interface OfferPricing {
  quantitiesByLine: Map<number, number>;
  markupFactor: BigNumber;
}

interface PricedLines {
  lines: BasketLine[];
  offeredUnits: number;
}

interface OfferQuantity {
  offeredUnits: number;
  capacity: OfferInput["capacity"];
}

export function netPrice({ price, discount }: { price: string; discount: string | null }) {
  const discountRate = new BigNumber(discount ?? 0).shiftedBy(-2);
  return new BigNumber(price).times(new BigNumber(1).minus(discountRate)).toFixed();
}

export function lineAmount({
  unitPrice,
  quantity,
  currency,
}: Pick<BasketLine, "unitPrice" | "quantity"> & { currency: string }) {
  return new BigNumber(unitPrice).times(quantity).toFixed(currencyFractionDigits({ currency }));
}

export function basketAmount({ lines, currency }: Pick<Basket, "lines" | "currency">) {
  return lines
    .reduce((sum, line) => sum.plus(line.total), new BigNumber(0))
    .toFixed(currencyFractionDigits({ currency }));
}

export function supplierPrices({ baseline, multiplier }: { baseline: Basket; multiplier: number }) {
  return baseline.lines.map(({ lineId, sku, quantity, unitPrice }) => ({
    lineId,
    sku,
    quantity,
    floor: new BigNumber(unitPrice).times(multiplier).toFixed(),
  }));
}

export function assessOffer({
  baseline,
  prices,
  capacity,
  proposal,
}: OfferInput): { offer: Offer } | { error: string } {
  const pricing = prepareOfferPricing({ baseline, proposal });
  if ("error" in pricing) return pricing;

  const priced = priceOfferLines({ baseline, prices, capacity, ...pricing });
  if ("error" in priced) return priced;

  const { lines, offeredUnits } = priced;
  const error = capacityError({ offeredUnits, capacity });
  if (error) return { error };

  const { currency } = baseline;
  return {
    offer: {
      currency,
      lines,
      total: basketAmount({ lines, currency }),
      leadTime: `${proposal.leadTimeDays} days`,
      paymentTerms: proposal.paymentTerms,
      ineligibilityReasons: ineligibilityReasons({ offeredUnits, capacity }),
    },
  };
}

function prepareOfferPricing({
  baseline,
  proposal,
}: Pick<OfferInput, "baseline" | "proposal">): OfferPricing | { error: string } {
  const quantitiesByLine = new Map(
    proposal.quantities.map(({ lineId, quantity }) => [lineId, quantity]),
  );
  const hasDuplicates = quantitiesByLine.size !== proposal.quantities.length;
  if (hasDuplicates || quantitiesByLine.size !== baseline.lines.length) {
    return { error: "Include each requested line exactly once, using zero for unfilled lines." };
  }

  const markup = new BigNumber(proposal.markupPercent);
  if (!markup.isFinite() || markup.lt(0)) return { error: "Markup must be nonnegative." };
  return { quantitiesByLine, markupFactor: markup.shiftedBy(-2).plus(1) };
}

function priceOfferLines({
  baseline,
  prices,
  capacity,
  quantitiesByLine,
  markupFactor,
}: Omit<OfferInput, "proposal"> & OfferPricing): PricedLines | { error: string } {
  const lines: BasketLine[] = [];
  let offeredUnits = 0;
  for (const [index, line] of baseline.lines.entries()) {
    const quantity = quantitiesByLine.get(line.lineId);
    if (quantity === undefined || quantity > line.quantity) {
      return { error: `Include line ${line.lineId} with 0 to ${line.quantity} units.` };
    }
    offeredUnits += quantity;
    if (!quantity && capacity.maxUnits > 0) continue;

    const price = new BigNumber(prices[index].floor)
      .times(markupFactor)
      .decimalPlaces(UNIT_PRICE_DIGITS);
    if (price.lte(0)) {
      return { error: `Unit prices must be positive at ${UNIT_PRICE_DIGITS} decimal places.` };
    }
    const unitPrice = price.toFixed();
    const total = lineAmount({ unitPrice, quantity, currency: baseline.currency });
    lines.push({ ...line, quantity, unitPrice, total });
  }
  return { lines, offeredUnits };
}

function capacityError({ offeredUnits, capacity }: OfferQuantity) {
  const { maxUnits } = capacity;
  if (maxUnits === 0 && offeredUnits > 0) return "Quote zero units on every line.";
  if (maxUnits > 0 && (!offeredUnits || offeredUnits > maxUnits)) {
    return `Offer between 1 and ${maxUnits} units in total.`;
  }
}

function ineligibilityReasons({ offeredUnits, capacity }: OfferQuantity) {
  if (offeredUnits === capacity.requestedUnits) return [];
  if (capacity.maxUnits < capacity.requestedUnits) return [INSUFFICIENT_CAPACITY];
  return ["incomplete_basket"];
}
