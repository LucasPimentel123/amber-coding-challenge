import type { CellComparison, SourceComparison } from "../types/verified-quotation";
import type { Cell } from "../types/workbook";

function normalizeText({ text }: { text: string }): string {
  // Treat line breaks, tabs and repeated spaces inside a cell as a single space.
  return text.trim().replace(/\s+/g, " ");
}

export function matchesText({ cell, value }: CellComparison): boolean {
  if (cell.kind !== "string" && cell.kind !== "number") return false;
  return containsText({ text: cell.text, value });
}

export function containsText({ text, value }: { text: string; value: string }): boolean {
  const source = normalizeText({ text });
  const phrase = normalizeText({ text: value });
  if (!phrase) return false;
  // Keep Unicode letters, numbers and identifier separators together to avoid partial matches.
  const wordCharacter = /[\p{L}\p{N}_/-]/u;
  let start = source.indexOf(phrase);
  while (start >= 0) {
    const before = source[start - 1] ?? "";
    const after = source[start + phrase.length] ?? "";
    if (!wordCharacter.test(before) && !wordCharacter.test(after)) return true;
    start = source.indexOf(phrase, start + 1);
  }
  return false;
}

export function matchesCommercialTerms({ cell, value }: CellComparison): boolean {
  if (cell.kind !== "string" && cell.kind !== "number") return false;
  const source = normalizeText({ text: cell.text });
  const terms = normalizeText({ text: value });
  if (source === terms) return true;
  // Strip only a digit-free label ending in ":" or "：" so "Up to 60 days" stays intact.
  const withoutLabel = source.replace(/^[^\d:：]+[:：]\s*/u, "");
  return withoutLabel === terms;
}

export function matchesJoinedText({ sources, value }: SourceComparison): boolean {
  if (sources.length < 2 || !sources.every((cell) => cell.kind === "string")) return false;
  const text = sources.map((cell) => cell.value).join(" ");
  return normalizeText({ text }) === normalizeText({ text: value });
}

export function matchesSplitLeadTime({ sources, value }: SourceComparison): boolean {
  const [first, second, extra] = sources;
  if (!first || !second || extra) return false;
  return (
    matchesDurationWithUnit({ amount: first, header: second, value }) ||
    matchesDurationWithUnit({ amount: second, header: first, value })
  );
}

function matchesDurationWithUnit({
  amount,
  header,
  value,
}: {
  amount: Cell;
  header: Cell;
  value: string;
}): boolean {
  if (header.kind !== "string" || (amount.kind !== "number" && amount.kind !== "string"))
    return false;
  const duration = String(amount.value).trim();
  // Require a digit in the duration while allowing ranges such as "4-6".
  if (!/\d/.test(duration) || !value.startsWith(duration)) return false;
  const unit = value.slice(duration.length).trim().toLowerCase();
  // Allow multiword and non-Latin units such as "business days" and "天".
  return (
    /^[\p{L} ]+$/u.test(unit) && containsText({ text: header.value.toLowerCase(), value: unit })
  );
}
