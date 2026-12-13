import type { CellComparison } from "../types/verified-quotation";
import type { Cell } from "../types/workbook";
import { parseNumberText } from "./number-context";

const PERCENT_SHIFT = 2;
const FORMULA_RELATIVE_TOLERANCE = 1e-12;
const MAX_FORMULA_DIFFERENCE = 1e-6;
// Capture the entire signed number so "1 250.00" cannot match "250" on its own.
const NUMBER_CANDIDATE = /[+-]?\d+(?:[., ]\d+)*/g;

export function matchesDiscount({ cell, value }: CellComparison): boolean {
  const shift = isPercentage({ cell }) ? PERCENT_SHIFT : 0;
  return matchesDecimal({ cell, value, shift });
}

function isPercentage({ cell }: { cell: Cell }): boolean {
  // Excel treats quoted and escaped percent signs as literal text.
  const format = cell.numberFormat?.replace(/"[^"]*"|\\./g, "");
  return format?.includes("%") ?? cell.text.includes("%");
}

export function matchesDecimal({
  cell,
  value,
  shift = 0,
  confirmedByTotal = false,
}: CellComparison & { shift?: number; confirmedByTotal?: boolean }): boolean {
  const expected = canonicalDecimal({ value });
  if (cell.kind === "string") {
    return containsDecimal({
      text: cell.value,
      expected,
      decimal: cell.decimalSeparator,
      corroborated: confirmedByTotal,
    });
  }
  if (cell.kind !== "number") return false;
  if (canonicalDecimal({ value: String(cell.value), shift }) === expected) return true;
  if (!cell.formula) return false;

  const result = cell.value * 10 ** shift;
  return matchesDisplayedResult({ result, text: cell.text, value, expected });
}

function matchesDisplayedResult({
  result,
  text,
  value,
  expected,
}: {
  result: number;
  text: string;
  value: string;
  expected: string;
}): boolean {
  const difference = Math.abs(result - Number(value));
  const tolerance = Math.min(FORMULA_RELATIVE_TOLERANCE * Math.abs(result), MAX_FORMULA_DIFFERENCE);
  return difference <= tolerance && containsDecimal({ text, expected, corroborated: true });
}

function normalizeNumericText({ text }: { text: string }): string {
  return text
    .replaceAll("−", "-")
    // Normalize Unicode spaces, including nonbreaking thousands separators.
    .replace(/\p{Zs}+/gu, " ")
    // Keep the sign attached to the amount when a currency symbol intervenes, e.g. "-$ 12".
    .replace(/([+-])\s*\p{Sc}\s*(?=\d)/gu, "$1");
}

function containsDecimal({
  text,
  expected,
  decimal,
  corroborated = false,
}: {
  text: string;
  expected: string;
  decimal?: "." | ",";
  corroborated?: boolean;
}): boolean {
  const source = normalizeNumericText({ text });
  for (const match of source.matchAll(NUMBER_CANDIDATE)) {
    const token = match[0];
    if (!isStandaloneNumber({ source, start: match.index, end: match.index + token.length }))
      continue;
    const dot = decimal === "," ? null : parseNumberText({ token, decimal: "." });
    const comma = decimal === "." ? null : parseNumberText({ token, decimal: "," });
    if (dot !== null && comma !== null && dot !== comma && !corroborated) continue;
    if ([dot, comma].some((value) => value !== null && canonicalDecimal({ value }) === expected))
      return true;
  }
  return false;
}

function isStandaloneNumber({
  source,
  start,
  end,
}: {
  source: string;
  start: number;
  end: number;
}): boolean {
  const before = source[start - 1] ?? "";
  const after = source[end] ?? "";
  // Reject fragments of identifiers, decimals, dates and ranges such as "ABC12" or "10-20".
  if (/[\p{L}\d.,/+-]/u.test(before) || /[/+-]/.test(after)) return false;
  // An exponent immediately after the token makes "1" only part of "1e-3".
  return !/^[Ee][+-]?\d/.test(source.slice(end));
}

function canonicalDecimal({ value, shift = 0 }: { value: string; shift?: number }): string {
  const [mantissa, exponent = "0"] = value.split("e");
  // Separate the sign and discard leading zeros before counting significant digits.
  const [whole, fraction = ""] = mantissa.replace(/^-/, "").split(".");
  const digits = (whole + fraction).replace(/^0+/, "");
  if (!digits) return "0";
  // Keep the last nonzero digit ($1) and move trailing zeros into the exponent.
  const coefficient = digits.replace(/([1-9])0+$/, "$1");
  const trailingZeros = digits.length - coefficient.length;
  const decimalShift = Number(exponent) + shift - fraction.length + trailingZeros;
  const sign = value.startsWith("-") ? "-" : "";
  return sign + coefficient + "e" + decimalShift;
}
