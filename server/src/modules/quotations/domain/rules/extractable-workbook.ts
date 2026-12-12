import { UnreadableFileException } from "../../../../shared/exceptions/unreadable-file.exception";
import type { QuotationIssue } from "../types/quotation-issue";
import type { Cell, Workbook, Worksheet } from "../types/workbook";
import { type CellPosition, parseCellAddress, rangeStart, toColumnName } from "./cell-address";
import { WORKBOOK_LIMITS } from "./workbook-limits";

export const HIDDEN_CONTENT_SKIPPED = "hidden_content_skipped";

export interface ExtractableWorkbook {
  workbook: Workbook;
  issues: QuotationIssue[];
}

interface VisibleWorksheet {
  worksheet: Worksheet;
  issue: QuotationIssue | null;
}

export function toExtractableWorkbook(workbook: Workbook): ExtractableWorkbook {
  const visibleWorksheets = workbook.worksheets
    .filter((worksheet) => worksheet.visibility === "visible")
    .map(withoutHiddenCells);
  const extractable = { worksheets: visibleWorksheets.map(({ worksheet }) => worksheet) };
  assertReadableContent({
    totalCells: countCells(workbook),
    extractableCells: countCells(extractable),
  });
  return {
    workbook: extractable,
    issues: [
      ...hiddenWorksheetIssues(workbook),
      ...visibleWorksheets.flatMap(({ issue }) => issue ?? []),
    ],
  };
}

function countCells(workbook: Workbook): number {
  return workbook.worksheets.reduce((total, worksheet) => total + worksheet.cells.length, 0);
}

function withoutHiddenCells(worksheet: Worksheet): VisibleWorksheet {
  const hiddenRows = new Set(worksheet.hiddenRows);
  const hiddenColumns = new Set(worksheet.hiddenColumns);
  const isHidden = ({ row, column }: CellPosition) =>
    hiddenRows.has(row) || hiddenColumns.has(column);

  const visibleCells: Cell[] = [];
  const hiddenCells: Cell[] = [];
  for (const cell of worksheet.cells) (isHidden(cell) ? hiddenCells : visibleCells).push(cell);
  return {
    worksheet: {
      ...worksheet,
      hiddenRows: [],
      hiddenColumns: [],
      mergedRanges: worksheet.mergedRanges.filter(
        (range) => !startsInHiddenCell({ range, isHidden }),
      ),
      cells: visibleCells,
    },
    issue: hiddenCells.length > 0 ? hiddenCellsIssue({ worksheet, hiddenCells }) : null,
  };
}

function startsInHiddenCell({
  range,
  isHidden,
}: {
  range: string;
  isHidden: (position: CellPosition) => boolean;
}): boolean {
  const start = parseCellAddress(rangeStart(range));
  return start !== null && isHidden(start);
}

function hiddenWorksheetIssues(workbook: Workbook): QuotationIssue[] {
  return workbook.worksheets
    .filter((worksheet) => worksheet.visibility !== "visible" && worksheet.cells.length > 0)
    .map((worksheet) => ({
      code: HIDDEN_CONTENT_SKIPPED,
      field: null,
      message: `Worksheet "${worksheet.name}" is hidden and was not read.`,
      cells: [],
    }));
}

function hiddenCellsIssue({
  worksheet,
  hiddenCells,
}: {
  worksheet: Worksheet;
  hiddenCells: Cell[];
}): QuotationIssue {
  const rows = worksheet.hiddenRows.filter((row) => hiddenCells.some((cell) => cell.row === row));
  const columns = worksheet.hiddenColumns.filter((column) =>
    hiddenCells.some((cell) => cell.column === column),
  );
  return {
    code: HIDDEN_CONTENT_SKIPPED,
    field: null,
    message: `Worksheet "${worksheet.name}" has data in hidden ${describeHiddenLines({ rows, columns })}, which was not read.`,
    cells: hiddenCells.map((cell) => ({ sheet: worksheet.name, cell: cell.address })),
  };
}

function describeHiddenLines({ rows, columns }: { rows: number[]; columns: number[] }): string {
  const parts = [
    rows.length > 0 ? `${rows.length === 1 ? "row" : "rows"} ${rows.join(", ")}` : null,
    columns.length > 0
      ? `${columns.length === 1 ? "column" : "columns"} ${columns.map(toColumnName).join(", ")}`
      : null,
  ];
  return parts.filter((part) => part !== null).join(" and ");
}

function assertReadableContent({
  totalCells,
  extractableCells,
}: {
  totalCells: number;
  extractableCells: number;
}): void {
  if (totalCells === 0) {
    throw new UnreadableFileException({ reason: "empty", message: "The file has no data." });
  }
  if (extractableCells === 0) {
    throw new UnreadableFileException({
      reason: "empty",
      message:
        "The file only has data in hidden worksheets, rows or columns. Unhide them and upload the file again.",
    });
  }
  if (extractableCells > WORKBOOK_LIMITS.maxCells) {
    throw new UnreadableFileException({
      reason: "too_large",
      message: `The file has ${formatCount(extractableCells)} cells with data; the limit is ${formatCount(WORKBOOK_LIMITS.maxCells)}.`,
    });
  }
}

function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}
