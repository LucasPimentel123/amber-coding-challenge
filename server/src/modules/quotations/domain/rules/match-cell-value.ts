import type { CellComparison, QuotationField, SourceComparison } from "../types/verified-quotation";
import { matchesDecimal, matchesDiscount } from "./match-decimal";
import {
  containsText,
  matchesCommercialTerms,
  matchesJoinedText,
  matchesSplitLeadTime,
  matchesText,
} from "./match-text";

const currencyCodes = new Set(Intl.supportedValuesOf("currency"));

export function matchesCellValue({
  field,
  value,
  sources,
  confirmedByTotal = false,
}: SourceComparison & { field: QuotationField; confirmedByTotal?: boolean }): boolean {
  if (!sources.length || !value.trim()) return false;
  const everySource = (matches: (input: CellComparison) => boolean) =>
    sources.every((cell) => matches({ cell, value }));

  switch (field) {
    case "quotedSku":
      return everySource(matchesSku);
    case "quantity":
      return everySource(({ cell, value }) => matchesDecimal({ cell, value, confirmedByTotal }));
    case "unitPrice":
    case "quotedTotal":
      return everySource(matchesDecimal);
    case "discountPercent":
      return everySource(matchesDiscount);
    case "quotedOn":
      return everySource(matchesDate);
    case "currency":
      return everySource(matchesCurrency);
    case "leadTime":
      return everySource(matchesCommercialTerms) || matchesSplitLeadTime({ sources, value });
    case "paymentTerms":
      return everySource(matchesCommercialTerms) || matchesJoinedText({ sources, value });
    case "supplierName":
    case "description":
    case "label":
      return everySource(matchesText) || matchesJoinedText({ sources, value });
  }
}

function matchesSku({ cell, value }: CellComparison): boolean {
  return (cell.kind === "string" || cell.kind === "number") && cell.text === value;
}

function matchesDate({ cell, value }: CellComparison): boolean {
  if (cell.kind === "date") return cell.value.split("T")[0] === value;
  return cell.kind === "string" && containsText({ text: cell.value.replaceAll("/", "-"), value });
}

function matchesCurrency({ cell, value }: CellComparison): boolean {
  if (cell.kind !== "number" && cell.kind !== "string") return false;
  const codes = currenciesInText({ text: cell.text });
  // Excel format tags such as "[$USD-409]" put the currency code before the locale.
  for (const [, code] of cell.numberFormat?.matchAll(/\[\$([A-Z]{3})-/g) ?? []) {
    if (currencyCodes.has(code)) codes.add(code);
  }
  return codes.size === 1 && codes.has(value);
}

function currenciesInText({ text }: { text: string }): Set<string> {
  // Read whole Latin words so a longer word cannot supply a three-letter code.
  const words = text.match(/[a-z]+/gi) ?? [];
  const codes = new Set(words.filter((word) => currencyCodes.has(word)));
  // Accept mixed case when the code stands alone or follows a regular or full-width colon.
  const explicitCode = /(?:^|[:：])\s*([a-z]{3})\s*$/i.exec(text)?.[1].toUpperCase();
  if (explicitCode && currencyCodes.has(explicitCode)) codes.add(explicitCode);
  if (text.includes("€")) codes.add("EUR");
  // Require a word boundary so "AUS$" cannot be mistaken for "US$".
  if (/\bUS\$/i.test(text)) codes.add("USD");
  return codes;
}
