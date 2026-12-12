import { describe, expect, it } from "vitest";

import { scenarioStats, scenarioTitle } from "@/features/quotes/review/scenario-comparison";

import { aQuoteLine, aQuoteScenario, aScenarioReview } from "../../support/quotes.fixtures";

function aLine(sku: string, quantity: string | null) {
  return aQuoteLine({
    id: `line-${sku}-${quantity}`,
    quotedSku: sku,
    quantity,
    matchedVariant: null,
  });
}

const small = aQuoteScenario({
  id: "small",
  position: 1,
  label: null,
  lines: [aLine("A", "500"), aLine("B", "500")],
  review: aScenarioReview({ total: "8715.00" }),
});
const bulk = aQuoteScenario({
  id: "bulk",
  position: 2,
  label: null,
  lines: [aLine("A", "5000"), aLine("B", "5000")],
  review: aScenarioReview({ total: "80500.00" }),
});

function deltas(stats: ReturnType<typeof scenarioStats>) {
  return Object.fromEntries(stats.map(({ label, delta }) => [label, delta]));
}

describe("scenarioTitle", () => {
  it("names a scenario by the quantity every product shares", () => {
    expect(scenarioTitle(bulk)).toBe("5,000 units per product");
  });

  it("uses the buyer's corrected quantity", () => {
    const corrected = aQuoteScenario({
      lines: [aLine("A", "500"), { ...aLine("B", "50"), reviewedQuantity: "500" }],
    });

    expect(scenarioTitle(corrected)).toBe("500 units per product");
  });

  it("says so when quantities differ between products", () => {
    const mixed = aQuoteScenario({ lines: [aLine("A", "500"), aLine("B", "1200")] });

    expect(scenarioTitle(mixed)).toBe("Quantities vary by product");
  });
});

describe("scenarioStats", () => {
  it("shows the selected scenario's figures without differences", () => {
    expect(scenarioStats({ scenario: small })).toEqual([
      { label: "Order total", value: "USD 8,715.00", delta: null },
      { label: "Total units", value: "1,000", delta: null },
      { label: "Avg. unit price", value: "8.72", delta: null },
    ]);
  });

  it("compares another scenario with the selected one", () => {
    expect(deltas(scenarioStats({ scenario: bulk, compareTo: small }))).toEqual({
      "Order total": { label: "×9.2", tone: "neutral" },
      "Total units": { label: "×10", tone: "neutral" },
      "Avg. unit price": { label: "−7.6%", tone: "lower" },
    });
    expect(deltas(scenarioStats({ scenario: small, compareTo: bulk }))).toEqual({
      "Order total": { label: "÷9.2", tone: "neutral" },
      "Total units": { label: "÷10", tone: "neutral" },
      "Avg. unit price": { label: "+8.3%", tone: "higher" },
    });
  });

  it("doesn't compare amounts quoted in different currencies", () => {
    const euros = { ...bulk, currency: "EUR" };

    expect(deltas(scenarioStats({ scenario: euros, compareTo: small }))).toEqual({
      "Order total": null,
      "Total units": { label: "×10", tone: "neutral" },
      "Avg. unit price": null,
    });
  });

  it("leaves out figures an incomplete scenario can't support", () => {
    const incomplete = aQuoteScenario({
      lines: [aLine("A", "500"), aLine("B", null)],
      review: aScenarioReview({ total: null }),
    });

    expect(scenarioStats({ scenario: incomplete, compareTo: small })).toEqual([
      { label: "Order total", value: "Incomplete", delta: null },
      { label: "Total units", value: "Incomplete", delta: null },
      { label: "Avg. unit price", value: "Incomplete", delta: null },
    ]);
  });
});
