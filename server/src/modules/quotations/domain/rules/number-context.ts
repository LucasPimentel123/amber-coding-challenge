import type { Cell } from "../types/workbook";

type DecimalSeparator = "." | ",";

// A grouped integer starts with 1–3 digits. The capture fixes the thousands separator for all groups.
const GROUPED_INTEGER = /^[1-9]\d{0,2}([., ])\d{3}(?:\1\d{3})*$/;
// Match an unsigned sequence of decimal digits without separators.
const DIGITS = /^\d+$/;

export function parseNumberText({ token, decimal }: { token: string; decimal: DecimalSeparator }) {
  // Strip a single leading sign before validating the integer and fraction separately.
  const unsigned = token.replace(/^[+-]/, "");
  const [whole, fraction, extra] = unsigned.split(decimal);
  if (extra !== undefined || (fraction !== undefined && !DIGITS.test(fraction))) return null;
  if (!DIGITS.test(whole) && !GROUPED_INTEGER.test(whole)) return null;
  const grouping = decimal === "." ? "," : ".";
  return token.replaceAll(grouping, "").replaceAll(" ", "").replace("+", "").replace(decimal, ".");
}

export function withNumberContext({ cells }: { cells: Cell[] }): Cell[] {
  const byRow = rowLocales({ cells });
  const byCell = columnConventions({ cells });
  return cells.map((cell) => {
    if (cell.kind !== "string") return cell;
    const decimalSeparator = byRow.get(cell.row) ?? byCell.get(cell);
    return decimalSeparator ? { ...cell, decimalSeparator } : cell;
  });
}

function rowLocales({ cells }: { cells: Cell[] }) {
  const formats = new Map<number, DecimalSeparator>();
  const nextLocaleRow = new Map<number, number>();
  const locales = new Map<string, DecimalSeparator>();
  for (const cell of cells) {
    if (cell.kind !== "string") continue;
    const text = cell.value.trim();
    // Match a column explicitly identifying the locale used to format numbers.
    if (/^(?:locale|number format|numeric format)$/i.test(text)) {
      nextLocaleRow.set(cell.column, cell.row + 1);
      continue;
    }
    if (nextLocaleRow.get(cell.column) !== cell.row) continue;
    // Match a language and region tag, such as pt-BR or en_US.
    if (!/^[a-z]{2,3}[-_][a-z]{2}$/i.test(text)) continue;
    nextLocaleRow.set(cell.column, cell.row + 1);
    const locale = text.replace("_", "-");
    const separator = locales.get(locale) ?? localeDecimal({ locale });
    if (!separator) continue;
    locales.set(locale, separator);
    formats.set(cell.row, separator);
  }
  return formats;
}

function localeDecimal({ locale }: { locale: string }): DecimalSeparator | undefined {
  if (!Intl.NumberFormat.supportedLocalesOf(locale).length) return;
  const parts = new Intl.NumberFormat(locale).formatToParts(1.5);
  const separator = parts.find(({ type }) => type === "decimal")?.value;
  if (separator === "." || separator === ",") return separator;
}

function columnConventions({ cells }: { cells: Cell[] }) {
  const formats = new Map<Cell, DecimalSeparator>();
  for (const column of Map.groupBy(cells, (cell) => cell.column).values()) {
    let run: Cell[] = [];
    const separators = new Set<DecimalSeparator>();
    const finish = () => {
      const [separator] = separators;
      if (separators.size === 1) {
        for (const cell of run) formats.set(cell, separator);
      }
      run = [];
      separators.clear();
    };
    for (const cell of column) {
      const token = cell.kind === "string" ? cell.value.trim() : "";
      const dot = parseNumberText({ token, decimal: "." });
      const comma = parseNumberText({ token, decimal: "," });
      if (dot === null && comma === null) {
        finish();
        continue;
      }
      const previous = run.at(-1);
      if (previous && cell.row !== previous.row + 1) finish();
      run.push(cell);
      if (dot === null) separators.add(",");
      if (comma === null) separators.add(".");
    }
    finish();
  }
  return formats;
}
