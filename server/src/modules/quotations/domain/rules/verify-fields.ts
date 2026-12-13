import type { SourceCells } from "../types/cell-reference";
import type { ExtractedField } from "../types/extracted-quotation";
import type { QuotationIssue } from "../types/quotation-issue";
import type { QuotationField, VerifiedFields } from "../types/verified-quotation";
import { matchesCellValue } from "./match-cell-value";
import { resolveSourceCells, type SourceError, type WorkbookIndex } from "./workbook-index";

export function verifyFields<Field extends QuotationField>({
  fields,
  index,
  confirmedByTotal = false,
}: {
  fields: Record<Field, ExtractedField>;
  index: WorkbookIndex;
  confirmedByTotal?: boolean;
}): VerifiedFields<Field> {
  const values = {} as Record<Field, string | null>;
  const sourceCells: SourceCells<Field> = {};
  const issues: QuotationIssue[] = [];

  for (const field of Object.keys(fields) as Field[]) {
    const extracted = fields[field];
    values[field] = null;
    if (!extracted) continue;

    const issue = checkField({ field, extracted, index, confirmedByTotal });
    if (issue) {
      issues.push(issue);
      continue;
    }
    values[field] = extracted.value;
    sourceCells[field] = extracted.cells;
  }
  return { ...values, sourceCells, issues };
}

interface FieldToVerify {
  field: QuotationField;
  extracted: NonNullable<ExtractedField>;
}

function checkField({
  field,
  extracted,
  index,
  confirmedByTotal,
}: FieldToVerify & { index: WorkbookIndex; confirmedByTotal: boolean }): QuotationIssue | null {
  const result = resolveSourceCells({ index, references: extracted.cells });
  if ("code" in result) return sourceIssue({ field, extracted, error: result });
  const comparison = { field, value: extracted.value, sources: result.sources, confirmedByTotal };
  if (matchesCellValue(comparison)) return null;
  return sourceValueMismatch({ field, extracted });
}

function sourceIssue({
  field,
  extracted,
  error,
}: FieldToVerify & { error: SourceError }): QuotationIssue {
  const { code, reference } = error;
  const reason = code === "source_cell_not_found" ? "was not found" : "has no usable value";
  return {
    code,
    field,
    cells: extracted.cells,
    message: `Source cell ${reference.sheet}!${reference.cell} ${reason}.`,
  };
}

function sourceValueMismatch({ field, extracted }: FieldToVerify): QuotationIssue {
  return {
    code: "source_value_mismatch",
    field,
    message: `Extracted ${field} "${extracted.value}" does not match its source.`,
    cells: extracted.cells,
  };
}
