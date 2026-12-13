export const SHEET_VISIBILITIES = ["visible", "hidden", "veryHidden"] as const;

export type SheetVisibility = (typeof SHEET_VISIBILITIES)[number];

export type CellValue =
  | { kind: "string"; value: string; decimalSeparator?: "." | "," }
  | { kind: "number"; value: number }
  | { kind: "boolean"; value: boolean }
  | { kind: "date"; value: string }
  | { kind: "error"; value: string }
  | { kind: "missing"; value: null };

export type Cell = CellValue & {
  address: string;
  row: number;
  column: number;
  text: string;
  numberFormat: string | null;
  formula: string | null;
};

export interface Worksheet {
  name: string;
  visibility: SheetVisibility;
  hiddenRows: number[];
  hiddenColumns: number[];
  mergedRanges: string[];
  cells: Cell[];
}

export interface Workbook {
  worksheets: Worksheet[];
}
