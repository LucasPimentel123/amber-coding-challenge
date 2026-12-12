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
  let sum: BigNumber | null = new BigNumber(0);
  for (const line of scenario.lines) {
    const quantity = line.quantity === null ? null : new BigNumber(line.quantity);
    const expected = lineTotal({ line, quantity });
    sum = sum !== null && expected !== null ? sum.plus(expected) : null;
    lines.push({
      ...line,
      issues: [
        ...line.issues,
        ...checkQuantity({ line, quantity }),
        ...checkTotal({ record: line, expected, digits }),
      ],
    });
  }
  return { lines, issues: checkTotal({ record: scenario, expected: sum, digits }) };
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

function checkTotal({
  record,
  expected,
  digits,
}: {
  record: VerifiedLine | VerifiedScenario;
  expected: BigNumber | null;
  digits: number;
}): QuotationIssue[] {
  if (expected === null || record.quotedTotal === null) return [];
  const calculated = expected.toFixed(digits);
  const quoted = new BigNumber(record.quotedTotal).toFixed(digits);
  if (calculated === quoted) return [];
  return [
    {
      code: "total_mismatch",
      field: "quotedTotal",
      message: `Quoted total ${quoted} differs from the calculated total of ${calculated}.`,
      cells: record.sourceCells.quotedTotal ?? [],
    },
  ];
}
