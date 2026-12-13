import BigNumber from "bignumber.js";
import * as z from "zod";
import { currencyFractionDigits } from "../../../quotations/domain/rules/currency-digits";
import type { Basket, BasketLine, Offer } from "../types/negotiation";
import { INSUFFICIENT_CAPACITY, type orderCapacity } from "./capacity";

export const UNIT_PRICE_DIGITS = 4;

export const supplierResponse = z.object({
  message: z.string().trim().min(1),
  offer: z.object({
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

export function netPrice({ price, discount }: { price: string; discount: string | null }) {
  return new BigNumber(price)
    .times(new BigNumber(1).minus(new BigNumber(discount ?? 0).shiftedBy(-2)))
    .toFixed();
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
}: {
  baseline: Basket;
  prices: ReturnType<typeof supplierPrices>;
  capacity: ReturnType<typeof orderCapacity>;
  proposal: SupplierResponse["offer"];
}): { offer: Offer } | { error: string } {
  const quantities = new Map(proposal.quantities.map((item) => [item.lineId, item.quantity]));
  if (quantities.size !== proposal.quantities.length || quantities.size !== baseline.lines.length) {
    return { error: "Include each requested line exactly once, using zero for unfilled lines." };
  }
  const markup = new BigNumber(proposal.markupPercent);
  if (!markup.isFinite() || markup.lt(0)) return { error: "Markup must be nonnegative." };
  const factor = markup.shiftedBy(-2).plus(1);
  const { currency } = baseline;
  const lines: BasketLine[] = [];
  const { maxUnits, requestedUnits } = capacity;
  let offered = 0;
  for (const [index, line] of baseline.lines.entries()) {
    const quantity = quantities.get(line.lineId);
    if (quantity === undefined || quantity > line.quantity) {
      return { error: `Include line ${line.lineId} with 0 to ${line.quantity} units.` };
    }
    offered += quantity;
    if (!quantity && maxUnits > 0) continue;
    const price = new BigNumber(prices[index].floor).times(factor).decimalPlaces(UNIT_PRICE_DIGITS);
    if (price.lte(0))
      return { error: `Unit prices must be positive at ${UNIT_PRICE_DIGITS} decimal places.` };
    const unitPrice = price.toFixed();
    const total = lineAmount({ unitPrice, quantity, currency });
    lines.push({ ...line, quantity, unitPrice, total });
  }
  if (maxUnits === 0 && offered > 0) return { error: "Quote zero units on every line." };
  if (maxUnits > 0 && (!offered || offered > maxUnits)) {
    return { error: `Offer between 1 and ${maxUnits} units in total.` };
  }
  return {
    offer: {
      currency,
      lines,
      total: basketAmount({ lines, currency }),
      leadTime: `${proposal.leadTimeDays} days`,
      paymentTerms: proposal.paymentTerms,
      ineligibilityReasons:
        offered === requestedUnits
          ? []
          : [maxUnits < requestedUnits ? INSUFFICIENT_CAPACITY : "incomplete_basket"],
    },
  };
}
