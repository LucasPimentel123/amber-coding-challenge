import { describe, expect, it } from "vitest";
import { orderCapacity } from "../../../../../../src/modules/negotiations/domain/rules/capacity";
import {
  assessOffer,
  netPrice,
  supplierPrices,
  supplierResponse,
} from "../../../../../../src/modules/negotiations/domain/rules/offer";

const baseline = {
  currency: "USD",
  total: "1000",
  paymentTerms: null,
  leadTime: null,
  lines: [
    { lineId: 1, productVariantId: "first", sku: "A", quantity: 80, unitPrice: "10", total: "800" },
    {
      lineId: 2,
      productVariantId: "second",
      sku: "B",
      quantity: 20,
      unitPrice: "10",
      total: "200",
    },
  ],
};
const prices = supplierPrices({ baseline, multiplier: 1.1 });
const capacity = orderCapacity({ baseline, capacityPercent: 100 });

function evaluate(first: number, second: number, capacityPercent = 60) {
  return assessOffer({
    baseline,
    prices,
    capacity: orderCapacity({ baseline, capacityPercent }),
    proposal: {
      markupPercent: "5",
      leadTimeDays: 29,
      paymentTerms: "40/60",
      quantities: [
        { lineId: 2, quantity: second },
        { lineId: 1, quantity: first },
      ],
    },
  });
}

describe("supplier offers", () => {
  it("accepts zero markup but rejects a reduction below the private floor", () => {
    const proposal = {
      markupPercent: "-30",
      leadTimeDays: 25,
      paymentTerms: "40/60",
      quantities: baseline.lines.map(({ lineId, quantity }) => ({ lineId, quantity })),
    };
    expect(supplierResponse.safeParse({ message: "Our offer", offer: proposal }).success).toBe(
      false,
    );
    expect(assessOffer({ baseline, prices, capacity, proposal })).toHaveProperty("error");

    const { offer } = supplierResponse.parse({
      message: "Our final price",
      offer: { ...proposal, markupPercent: "0" },
    });
    expect(assessOffer({ baseline, prices, capacity, proposal: offer })).toMatchObject({
      offer: { total: "1100.00", ineligibilityReasons: [] },
    });
  });

  it("applies a single markup to private prices without rounding a discounted unit twice", () => {
    expect(netPrice({ price: "10.01", discount: "5" })).toBe("9.5095");
    expect(prices[0].floor).toBe("11");
    expect(evaluate(80, 20, 100)).toMatchObject({
      offer: {
        total: "1155.00",
        lines: [{ unitPrice: "11.55" }, { unitPrice: "11.55" }],
        ineligibilityReasons: [],
      },
    });
  });

  it("rounds negotiated unit prices before deriving line and order totals", () => {
    const result = assessOffer({
      baseline,
      prices,
      capacity,
      proposal: {
        markupPercent: "18.181818181818",
        leadTimeDays: 30,
        paymentTerms: "40/60",
        quantities: [
          { lineId: 1, quantity: 80 },
          { lineId: 2, quantity: 20 },
        ],
      },
    });
    expect(result).toMatchObject({
      offer: {
        total: "1300.00",
        lines: [{ unitPrice: "13", total: "1040.00" }, { unitPrice: "13" }],
      },
    });
  });

  it("limits total units, preserves a partial offer and excludes it from full-order ranking", () => {
    expect(evaluate(60, 0)).toMatchObject({
      offer: {
        lines: [{ sku: "A", quantity: 60 }],
        total: "693.00",
        ineligibilityReasons: ["insufficient_capacity"],
      },
    });
    expect(evaluate(60, 1)).toHaveProperty("error");
    expect(evaluate(0, 0)).toHaveProperty("error");
    expect(evaluate(1, 21)).toHaveProperty("error");
  });

  it("rounds down once across all lines and permits no whole units for a single item", () => {
    const lines = baseline.lines.map((line) => ({ ...line, quantity: 1 }));
    expect(orderCapacity({ baseline: { ...baseline, lines }, capacityPercent: 60 }).maxUnits).toBe(
      1,
    );
    const single = { ...baseline, lines: lines.slice(0, 1) };
    const limit = orderCapacity({ baseline: single, capacityPercent: 60 });
    const quote = (quantity: number) =>
      assessOffer({
        baseline: single,
        prices: supplierPrices({ baseline: single, multiplier: 1 }),
        capacity: limit,
        proposal: {
          markupPercent: "0",
          leadTimeDays: 25,
          paymentTerms: "40/60",
          quantities: [{ lineId: 1, quantity }],
        },
      });
    expect(quote(1)).toHaveProperty("error");
    expect(quote(0)).toMatchObject({
      offer: {
        total: "0.00",
        lines: [{ quantity: 0 }],
        ineligibilityReasons: ["insufficient_capacity"],
      },
    });
  });

  it.each([[1, 1], [1, 3], [1]])(
    "rejects duplicate, foreign and missing lines (%i, %i)",
    (...ids) => {
      const result = assessOffer({
        baseline,
        prices,
        capacity,
        proposal: {
          markupPercent: "1",
          leadTimeDays: 2,
          paymentTerms: "40/60",
          quantities: ids.map((lineId) => ({ lineId, quantity: 1 })),
        },
      });
      expect(result).toHaveProperty("error");
    },
  );

  it("rejects blank terms, invalid quantities and fractional days at the model boundary", () => {
    const offer = { markupPercent: "10", paymentTerms: "40/60", leadTimeDays: 2, quantities: [] };
    for (const invalid of [
      { paymentTerms: " " },
      { leadTimeDays: 1.5 },
      { markupPercent: "NaN" },
      { quantities: [{ lineId: 1, quantity: -1 }] },
      { quantities: [{ lineId: 2, quantity: 1.5 }] },
    ]) {
      expect(
        supplierResponse.safeParse({ message: "Hello", offer: { ...offer, ...invalid } }).success,
      ).toBe(false);
    }
  });
});
