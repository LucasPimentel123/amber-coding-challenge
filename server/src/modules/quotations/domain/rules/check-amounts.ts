import BigNumber from "bignumber.js";
import type { QuotationIssue } from "../types/quotation-issue";
import type { VerifiedLine, VerifiedScenario } from "../types/verified-quotation";

const DEFAULT_FRACTION_DIGITS = 2;
const PERCENT_SCALE = 2;

function fractionDigits({ currency }: VerifiedScenario): number {
  if (!currency) return DEFAULT_FRACTION_DIGITS;
  return (
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? DEFAULT_FRACTION_DIGITS
  );
}

export function checkAmounts({ scenario }: { scenario: VerifiedScenario }) {
  const digits = fractionDigits(scenario);
  const lines: VerifiedLine[] = [];
  let unroundedSum = new BigNumber(0);
  let roundedLineSum = new BigNumber(0);
  let complete = true;
  for (const line of scenario.lines) {
    const quantity = line.quantity === null ? null : new BigNumber(line.quantity);
    const expected = lineTotal({ line, quantity });
    const issues = [...line.issues, ...checkQuantity({ line, quantity })];
    if (expected === null) {
      complete = false;
    } else {
      const calculated = expected.toFixed(digits);
      const quoted = quotedAmount({ record: line, digits });
      unroundedSum = unroundedSum.plus(expected);
      roundedLineSum = roundedLineSum.plus(quoted ?? calculated);
      issues.push(...checkTotal({ record: line, quoted, calculated }));
    }
    lines.push({ ...line, issues });
  }
  if (!complete) return { lines, issues: [] };
  const issues = checkTotal({
    record: scenario,
    quoted: quotedAmount({ record: scenario, digits }),
    calculated: unroundedSum.toFixed(digits),
    roundedLineSum: roundedLineSum.toFixed(digits),
  });
  return { lines, issues };
}

interface LineAmount {
  line: VerifiedLine;
  quantity: BigNumber | null;
}

function lineTotal({ line, quantity }: LineAmount): BigNumber | null {
  if (quantity === null || line.unitPrice === null) return null;
  if (line.issues.some((issue) => issue.field === "discountPercent")) return null;
  const discount = new BigNumber(line.discountPercent ?? 0).shiftedBy(-PERCENT_SCALE);
  return quantity.times(line.unitPrice).times(new BigNumber(1).minus(discount));
}

function checkQuantity({ line, quantity }: LineAmount): QuotationIssue[] {
  if (quantity === null || quantity.isInteger()) return [];
  return [
    {
      code: "fractional_quantity",
      field: "quantity",
      message: `Expected a whole number for quantity, found ${line.quantity}.`,
      cells: line.sourceCells.quantity ?? [],
    },
  ];
}

function quotedAmount({
  record,
  digits,
}: {
  record: VerifiedLine | VerifiedScenario;
  digits: number;
}): string | undefined {
  if (record.quotedTotal === null) return undefined;
  return new BigNumber(record.quotedTotal).toFixed(digits);
}

function checkTotal({
  record,
  quoted,
  calculated,
  roundedLineSum,
}: {
  record: VerifiedLine | VerifiedScenario;
  quoted: string | undefined;
  calculated: string;
  roundedLineSum?: string;
}): QuotationIssue[] {
  if (quoted === undefined || quoted === calculated || quoted === roundedLineSum) return [];
  const message =
    roundedLineSum !== undefined && roundedLineSum !== calculated
      ? `Quoted total ${quoted} differs from both the calculated total (${calculated}) and the sum of line totals (${roundedLineSum}).`
      : `Quoted total ${quoted} differs from the calculated total of ${calculated}.`;
  return [
    {
      code: "total_mismatch",
      field: "quotedTotal",
      message,
      cells: record.sourceCells.quotedTotal ?? [],
    },
  ];
}
