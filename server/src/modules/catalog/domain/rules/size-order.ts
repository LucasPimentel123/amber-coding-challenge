const LETTER_SIZES = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const NUMERIC_SIZE = /^\d+(-\d+)*$/;

const SIZE_GROUP = { letter: 0, numeric: 1, other: 2 } as const;

type SortKey = [group: number, ...parts: (number | string)[]];

function sortKey(size: string): SortKey {
  const letterRank = LETTER_SIZES.indexOf(size.toUpperCase());
  if (letterRank !== -1) {
    return [SIZE_GROUP.letter, letterRank];
  }
  if (NUMERIC_SIZE.test(size)) {
    return [SIZE_GROUP.numeric, ...size.split("-").map(Number)];
  }
  return [SIZE_GROUP.other, size];
}

function compareParts(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  return String(a).localeCompare(String(b));
}

function compareKeys(a: SortKey, b: SortKey): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const difference = compareParts(a[i], b[i]);
    if (difference !== 0) {
      return difference;
    }
  }
  return a.length - b.length;
}

export function sortSizes(sizes: string[]): string[] {
  return sizes
    .map((size) => ({ size, key: sortKey(size) }))
    .sort((a, b) => compareKeys(a.key, b.key))
    .map(({ size }) => size);
}
