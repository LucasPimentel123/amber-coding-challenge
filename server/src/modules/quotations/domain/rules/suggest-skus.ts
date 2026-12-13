const STYLE_NUMBER_WIDTH = 3;

export function suggestSkus({ quotedSku }: { quotedSku: string | null }): string[] {
  if (!quotedSku) return [];
  const [style, color, ...size] = quotedSku.split("-");
  if (!style || !color) return [];

  const candidates = new Set<string>();
  const normalizedColor = asLetters(color);
  // An O at the boundary can belong to the prefix or stand for a missing numeric zero.
  for (let width = 1; width <= STYLE_NUMBER_WIDTH; width++) {
    const prefix = asLetters(style.slice(0, -width));
    // Matches a two- or three-letter style prefix.
    if (!/^[A-Z]{2,3}$/.test(prefix)) continue;
    const number = style.slice(-width)
      .replaceAll("O", "0")
      .replaceAll("I", "1")
      .replaceAll("l", "1");
    // Matches the numeric portion of a style code before padding.
    if (!/^\d+$/.test(number)) continue;
    const code = prefix + number.padStart(STYLE_NUMBER_WIDTH, "0");
    const sku = [code, normalizedColor, ...size].join("-");
    if (sku !== quotedSku) candidates.add(sku);
  }
  return [...candidates];
}

function asLetters(segment: string) {
  return segment.replaceAll("0", "O").replaceAll("1", "I").replaceAll("l", "I");
}
