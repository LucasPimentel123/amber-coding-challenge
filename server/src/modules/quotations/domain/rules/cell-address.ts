export interface CellPosition {
  row: number;
  column: number;
}

const COLUMN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const COLUMN_BASE = COLUMN_LETTERS.length;
export const CELL_ADDRESS = /^([A-Z]+)([1-9][0-9]*)$/;
const RANGE_SEPARATOR = ":";

export function toCellAddress({ row, column }: CellPosition): string {
  return `${toColumnName(column)}${row}`;
}

export function parseCellAddress(address: string): CellPosition | null {
  const match = CELL_ADDRESS.exec(address);
  if (!match) return null;
  const [, letters, digits] = match;
  return { row: Number(digits), column: columnNumber(letters) };
}

export function rangeStart(range: string): string {
  const [start] = range.split(RANGE_SEPARATOR);
  return start;
}

export function toColumnName(column: number): string {
  let name = "";
  for (
    let remaining = column;
    remaining > 0;
    remaining = Math.floor((remaining - 1) / COLUMN_BASE)
  ) {
    name = COLUMN_LETTERS[(remaining - 1) % COLUMN_BASE] + name;
  }
  return name;
}

function columnNumber(letters: string): number {
  let column = 0;
  for (const letter of letters) column = column * COLUMN_BASE + COLUMN_LETTERS.indexOf(letter) + 1;
  return column;
}
