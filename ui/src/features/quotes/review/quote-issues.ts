import type { QuoteIssue, QuoteLine, QuoteScenario } from "@/features/quotes/quotes.queries";

export type IssueKind = "missing" | "inconsistent";

const MISSING_VALUE_CODES = new Set([
  "missing_supplier",
  "missing_currency",
  "missing_payment_terms",
  "missing_lead_time",
  "missing_quantity",
  "missing_unit_price",
]);

export function issueKind(issue: QuoteIssue): IssueKind {
  return MISSING_VALUE_CODES.has(issue.code) ? "missing" : "inconsistent";
}

export function scenarioName(scenario: Pick<QuoteScenario, "label" | "position">) {
  return scenario.label ?? `Scenario ${scenario.position}`;
}

export function lineCell(line: QuoteLine) {
  const [cell] = line.sourceCells.quotedSku ?? line.sourceCells.description ?? [];
  return cell;
}

export function cellLabel(cell: { sheet: string; cell: string } | undefined) {
  return cell ? `${cell.sheet} · ${cell.cell}` : null;
}

export function issuesFor(issues: QuoteIssue[], field: string) {
  return issues.filter((issue) => issue.field === field);
}

export function lineElementId(lineId: string) {
  return `quote-line-${lineId}`;
}
