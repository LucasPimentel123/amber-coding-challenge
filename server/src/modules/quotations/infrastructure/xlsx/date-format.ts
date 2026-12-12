export type DateFormatKind = "date" | "time" | "dateTime" | "duration";

const SECTION_SEPARATOR = /;(?=(?:[^"]*"[^"]*")*[^"]*$)/;
const LITERALS = /"[^"]*"|\\.|[_*]./g;
const ELAPSED_TIME = /\[(?:h+|m+|s+)\]/i;
const BRACKETED = /\[[^\]]*\]/g;
const AM_PM = /am\/pm|a\/p/gi;

export function classifyDateFormat(format: string): DateFormatKind {
  const [firstSection = ""] = format.split(SECTION_SEPARATOR);
  const tokens = firstSection.replace(LITERALS, "");
  if (ELAPSED_TIME.test(tokens)) return "duration";
  const codes = tokens.replace(BRACKETED, "").replace(AM_PM, "").toLowerCase();
  const hasTime = /[hs]/.test(codes);
  const hasDate = /[yd]/.test(codes) || (/m/.test(codes) && !hasTime);
  if (hasDate && hasTime) return "dateTime";
  return hasTime ? "time" : "date";
}
