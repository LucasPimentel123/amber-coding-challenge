import type { QuoteLine, QuoteScenario } from "@/features/quotes/quotes.queries";
import { formatAmount, formatQuantity } from "@/features/quotes/review/format";

const TIMES_THRESHOLD = 2;
const INCOMPLETE = "Incomplete";
const CENTS = 100;

const timesFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export type DeltaTone = "neutral" | "lower" | "higher";

export interface ScenarioStat {
  label: string;
  value: string;
  delta: { label: string; tone: DeltaTone } | null;
}

interface Figures {
  units: number | null;
  total: number | null;
  averageUnitPrice: number | null;
  currency: string | null;
}

type Change =
  { kind: "same" } | { kind: "changed"; isHigher: boolean; percent: string; times: string | null };

export function scenarioTitle(scenario: QuoteScenario) {
  const quantities = scenario.lines.map(quantityOf);
  const [first] = quantities;
  if (first === undefined) {
    return "No products";
  }
  if (first !== null && quantities.every((quantity) => Number(quantity) === Number(first))) {
    return `${formatQuantity(first)} ${Number(first) === 1 ? "unit" : "units"} per product`;
  }
  return "Quantities vary by product";
}

interface ScenarioStatsInput {
  scenario: QuoteScenario;
  compareTo?: QuoteScenario;
}

export function scenarioStats({ scenario, compareTo }: ScenarioStatsInput): ScenarioStat[] {
  const own = figures(scenario);
  const base = compareTo ? figures(compareTo) : null;
  const pricesCompare = base?.currency === own.currency;
  const total = pricesCompare ? changeBetween({ value: own.total, base: base?.total }) : null;
  const units = changeBetween({ value: own.units, base: base?.units });
  const price = pricesCompare
    ? changeBetween({ value: own.averageUnitPrice, base: base?.averageUnitPrice })
    : null;

  return [
    {
      label: "Order total",
      value: own.total === null ? INCOMPLETE : formatAmount(String(own.total), own.currency),
      delta: delta({ change: total, tone: "neutral" }),
    },
    {
      label: "Total units",
      value: own.units === null ? INCOMPLETE : formatQuantity(String(own.units)),
      delta: delta({ change: units, tone: "neutral" }),
    },
    {
      label: "Avg. unit price",
      value: formatAverageUnitPrice(own),
      delta: delta({
        change: price,
        tone: price?.kind === "changed" && !price.isHigher ? "lower" : "higher",
      }),
    },
  ];
}

function quantityOf(line: QuoteLine) {
  return line.reviewedQuantity ?? line.quantity;
}

function figures(scenario: QuoteScenario): Figures {
  const quantities = scenario.lines.map(quantityOf);
  const units =
    quantities.length > 0 && quantities.every((quantity) => quantity !== null)
      ? quantities.reduce((sum, quantity) => sum + Number(quantity), 0)
      : null;
  const total = scenario.review.total === null ? null : Number(scenario.review.total);
  return {
    units,
    total,
    averageUnitPrice: total !== null && units ? total / units : null,
    currency: scenario.reviewedCurrency ?? scenario.currency,
  };
}

interface ChangeInput {
  value: number | null;
  base: number | null | undefined;
}

function formatAverageUnitPrice({ total, units }: Figures) {
  if (total === null || !units) {
    return INCOMPLETE;
  }
  // Dividing whole cents keeps an exact half cent (87,150.00 over 10,000 units) from rounding down.
  return formatAmount(String(Math.round(Math.round(total * CENTS) / units) / CENTS));
}

function changeBetween({ value, base }: ChangeInput): Change | null {
  if (!value || !base) {
    return null;
  }
  const percent = ((Math.abs(value - base) / base) * 100).toFixed(1);
  if (percent === "0.0") {
    return { kind: "same" };
  }
  const ratio = Math.max(value, base) / Math.min(value, base);
  return {
    kind: "changed",
    isHigher: value > base,
    percent,
    times: ratio >= TIMES_THRESHOLD ? timesFormat.format(ratio) : null,
  };
}

function delta({
  change,
  tone,
}: {
  change: Change | null;
  tone: DeltaTone;
}): ScenarioStat["delta"] {
  if (change?.kind !== "changed") {
    return null;
  }
  const label = change.times
    ? `${change.isHigher ? "×" : "÷"}${change.times}`
    : `${change.isHigher ? "+" : "−"}${change.percent}%`;
  return { label, tone };
}
