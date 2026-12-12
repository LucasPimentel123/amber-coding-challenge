import type { SourceCells } from "./cell-reference";
import type { ExtractedLine, ExtractedQuotation, ExtractedScenario } from "./extracted-quotation";
import type { QuotationIssue } from "./quotation-issue";
import type { Cell } from "./workbook";

type QuoteField = Exclude<keyof ExtractedQuotation, "scenarios">;
type ScenarioField = Exclude<keyof ExtractedScenario, "lines">;
type LineField = keyof ExtractedLine;

export type QuotationField = QuoteField | ScenarioField | LineField;

export interface CellComparison {
  cell: Cell;
  value: string;
}

export interface SourceComparison {
  sources: Cell[];
  value: string;
}

export type VerifiedFields<Field extends QuotationField> = Record<Field, string | null> & {
  sourceCells: SourceCells<Field>;
  issues: QuotationIssue[];
};

export type VerifiedLine = VerifiedFields<LineField>;

export type VerifiedScenario = VerifiedFields<ScenarioField> & {
  lines: VerifiedLine[];
};

export type VerifiedQuotation = VerifiedFields<QuoteField> & {
  scenarios: VerifiedScenario[];
};
