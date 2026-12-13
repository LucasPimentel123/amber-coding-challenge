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
  const cited = Map.groupBy(
    lines.flatMap(({ sourceCells }) => Object.values(sourceCells).flat()),
    ({ sheet }) => sheet,
  );
  const issues: QuotationIssue[] = [];
  for (const [sheet, references] of bySheet) {
    const cells = index.get(sheet);
    if (!cells) continue;
    const identifierCells = references.flatMap(({ cell }) => cells.get(cell) ?? []);
    const citedCells = new Set(cited.get(sheet)?.map(({ cell }) => cell));
    const missingRows = findMissingRows({ identifierCells, cells: cells.values(), citedCells });
    for (const [row, evidence] of missingRows) {
      issues.push(possibleSkippedRowIssue({ sheet, row, evidence }));
    }
  }
  return issues;
}

function findMissingRows({
  identifierCells,
  cells,
  citedCells,
}: {
  identifierCells: Cell[];
  cells: Iterable<Cell>;
  citedCells: Set<string>;
}): Map<number, Cell[]> {
  const representedRows = new Set(identifierCells.map(({ row }) => row));
  if (representedRows.size < 2) return new Map();
  const firstRow = Math.min(...representedRows);
  const lastRow = Math.max(...representedRows);
  const identifierColumns = new Set(identifierCells.map(({ column }) => column));

  const rows = Map.groupBy([...cells].filter((cell) => hasCellData({ cell })), (cell) => cell.row);
  const header = rows.get(firstRow - 1);
  const missing = new Map<number, Cell[]>();
  for (const [row, contents] of rows) {
    if (row <= firstRow || row >= lastRow || representedRows.has(row)) continue;
    const evidence = contents.filter(
      (cell) => identifierColumns.has(cell.column) && !citedCells.has(cell.address),
    );
    if (evidence.length && !isStructuralRow({ contents, header })) missing.set(row, evidence);
  }
  return missing;
}

function isStructuralRow({ contents, header }: { contents: Cell[]; header?: Cell[] }): boolean {
  const [first, ...rest] = contents;
  const label = first.text.trim();
  // Match a standalone pagination marker, such as "Page 2 of 3" or "Página 2/3".
  if (!rest.length) return /^(?:page|página)\s+\d+\s*(?:of|de|\/)\s*\d+$/iu.test(label);
  // Match a complete total label, allowing a trailing colon.
  if (/^(?:sub\s*total|grand total|total)\s*:?$/i.test(label)) {
    // Match aggregate formulas at the start of a total cell.
    return rest.every(({ formula }) => formula && /^(?:SUM|SUBTOTAL)\s*\(/i.test(formula));
  }
  if (header?.length !== contents.length) return false;
  return contents.every(
    (cell, index) =>
      cell.kind === "string" &&
      cell.column === header[index].column &&
      cell.text.trim() === header[index].text.trim(),
  );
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
