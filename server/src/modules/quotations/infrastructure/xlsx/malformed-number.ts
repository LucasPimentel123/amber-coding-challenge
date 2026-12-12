import { attributesOf } from "./xlsx-package";

export interface MalformedNumber {
  worksheet: string;
  address: string | null;
  token: string;
}

const CELL_START = /<(?:[\w.-]+:)?c\b([^<>]*?)(\/?)>/g;
const VALUE = /<(?:[\w.-]+:)?v\b[^<>]*>([^<]*)<\/(?:[\w.-]+:)?v>/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const NUMERIC_TYPE = "n";

// SheetJS reads a numeric cell with parseFloat, which keeps 12 from "12x" and gives NaN for "abc".
export function findMalformedNumber({
  worksheet,
  xml,
}: {
  worksheet: string;
  xml: string;
}): MalformedNumber | null {
  const cellStarts = [...xml.matchAll(CELL_START)];
  for (const [index, start] of cellStarts.entries()) {
    const [tag, rawAttributes = "", selfClosing] = start;
    if (selfClosing) continue;
    const attributes = attributesOf(rawAttributes);
    if ((attributes.get("t") ?? NUMERIC_TYPE) !== NUMERIC_TYPE) continue;
    const body = xml.slice(start.index + tag.length, cellStarts[index + 1]?.index ?? xml.length);
    const token = VALUE.exec(body)?.[1]?.trim();
    if (!token || NUMBER.test(token)) continue;
    return { worksheet, address: attributes.get("r") ?? null, token };
  }
  return null;
}
