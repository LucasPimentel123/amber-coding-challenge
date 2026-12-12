import BigNumber from "bignumber.js";
import type { QuotationIssue } from "../../../../src/modules/quotations/domain/types/quotation-issue";
import type {
  VerifiedQuotation,
  VerifiedScenario,
} from "../../../../src/modules/quotations/domain/types/verified-quotation";
import type { ExpectedQuotation } from "./expected";

type Scenario = ExpectedQuotation["scenarios"][number];
type Differences = { flagged: string[]; silent: string[] };
const required = new Set(["supplierName", "currency", "paymentTerms", "leadTime", "quantity", "unitPrice"]);

export function evaluate(expected: ExpectedQuotation, actual: VerifiedQuotation) {
  const differences: Differences = { flagged: [], silent: [] };
  compareFields(differences, "quotation", expected, actual, ["supplierName", "quotedOn"]);
  for (const [index, scenario] of expected.scenarios.entries()) {
    const path = `scenario ${index + 1}`;
    const found = actual.scenarios[index];
    if (!found) {
      differences.silent.push(`${path} missing`);
      continue;
    }
    compareFields(differences, path, scenario, found, [
      "currency", "paymentTerms", "leadTime", "quotedTotal",
    ]);
    compareLines(differences, path, scenario, found);
  }
  for (const extra of actual.scenarios.slice(expected.scenarios.length)) {
    differences.silent.push(`unexpected scenario with ${extra.lines.length} lines`);
  }
  return differences;
}

function compareLines(
  differences: Differences,
  path: string,
  expected: Scenario,
  actual: VerifiedScenario,
) {
  const remaining = [...actual.lines];
  for (const line of expected.lines) {
    const location = `${path} ${line.quotedSku} (${expected.sheet}!${line.cell})`;
    const index = remaining.findIndex((item) => item.quotedSku === line.quotedSku);
    if (index === -1) {
      const flagged = hasMissingLineWarning(actual.issues, expected.sheet, line);
      differences[flagged ? "flagged" : "silent"].push(`${location} missing`);
      continue;
    }
    const [found] = remaining.splice(index, 1);
    compareFields(differences, location, line, found, [
      "quantity", "unitPrice", "discountPercent", "quotedTotal",
    ]);
  }
  for (const extra of remaining) {
    const flagged = extra.issues.some((issue) => issue.field === "quotedSku");
    differences[flagged ? "flagged" : "silent"].push(`${path} unexpected SKU ${extra.quotedSku}`);
  }
}

function hasMissingLineWarning(
  issues: QuotationIssue[],
  sheet: string,
  line: Scenario["lines"][number],
) {
  return issues.some((issue) => {
    if (issue.code === "missing_scenario_item") return issue.message.includes(`"${line.quotedSku}"`);
    return issue.code === "possible_skipped_row" &&
      issue.cells.some((source) => source.sheet === sheet && source.cell === line.cell);
  });
}

function compareFields<Field extends string>(
  differences: Differences,
  path: string,
  expected: Record<Field, string | number | null>,
  actual: Record<Field, string | null> & { issues: QuotationIssue[] },
  fields: Field[],
) {
  for (const field of fields) {
    const wanted = expected[field];
    const value = actual[field];
    const flagged = actual.issues.some((issue) => issue.field === field);
    if (matches(field, wanted, value)) {
      if (value === null && required.has(field) && !flagged) {
        differences.silent.push(`${path} missing ${field} without warning`);
      }
      continue;
    }
    differences[flagged ? "flagged" : "silent"].push(
      `${path} ${field} expected ${wanted}, got ${value}`,
    );
  }
}

function matches(field: string, expected: string | number | null, actual: string | null) {
  if (expected === actual) return true;
  if (actual === null || expected === null) return false;
  if (typeof expected === "number") {
    const value = new BigNumber(actual);
    return (field === "quotedTotal" ? value.decimalPlaces(2) : value).eq(expected);
  }
  const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, "");
  return field === "leadTime" && normalize(expected) === normalize(actual);
}
