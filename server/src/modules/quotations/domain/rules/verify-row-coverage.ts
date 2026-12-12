import type { QuotationIssue } from "../types/quotation-issue";
import type { VerifiedLine } from "../types/verified-quotation";
import type { Cell } from "../types/workbook";
import { hasCellData, type WorkbookIndex } from "./workbook-index";

export function verifyRowCoverage({
  lines,
  index,
}: {
  lines: VerifiedLine[];
  index: WorkbookIndex;
}): QuotationIssue[] {
  const identifiers = lines.flatMap(
    ({ sourceCells }) => sourceCells.quotedSku ?? sourceCells.description ?? [],
  );
  const bySheet = Map.groupBy(identifiers, ({ sheet }) => sheet);
  const issues: QuotationIssue[] = [];
  for (const [sheet, references] of bySheet) {
    const cells = index.get(sheet);
    if (!cells) continue;
    const identifierCells = references.flatMap(({ cell }) => cells.get(cell) ?? []);
    const missingRows = findMissingRows({ identifierCells, cells: cells.values() });
    for (const [row, evidence] of missingRows) {
      issues.push(possibleSkippedRowIssue({ sheet, row, evidence }));
    }
  }
  return issues;
}

function findMissingRows({
  identifierCells,
  cells,
}: {
  identifierCells: Cell[];
  cells: Iterable<Cell>;
}): Map<number, Cell[]> {
  const representedRows = new Set(identifierCells.map(({ row }) => row));
  if (representedRows.size < 2) return new Map();
  const firstRow = Math.min(...representedRows);
  const lastRow = Math.max(...representedRows);
  const identifierColumns = new Set(identifierCells.map(({ column }) => column));

  const evidence: Cell[] = [];
  for (const cell of cells) {
    if (cell.row <= firstRow || cell.row >= lastRow || representedRows.has(cell.row)) continue;
    if (identifierColumns.has(cell.column) && hasCellData({ cell })) evidence.push(cell);
  }
  return Map.groupBy(evidence, ({ row }) => row);
}

function possibleSkippedRowIssue({
  sheet,
  row,
  evidence,
}: {
  sheet: string;
  row: number;
  evidence: Cell[];
}): QuotationIssue {
  return {
    code: "possible_skipped_row",
    field: null,
    message: `Row ${row} may contain a quoted item that was not extracted.`,
    cells: evidence.map(({ address }) => ({ sheet, cell: address })),
  };
}
