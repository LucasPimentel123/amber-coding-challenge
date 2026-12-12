const BYTES_PER_MEGABYTE = 1024 * 1024;

export const WORKBOOK_LIMITS = {
  maxFileBytes: 10 * BYTES_PER_MEGABYTE,
  maxUncompressedBytes: 50 * BYTES_PER_MEGABYTE,
  maxXmlBytes: 5 * BYTES_PER_MEGABYTE,
  maxCells: 10_000,
} as const;

const TENTHS_PER_MEGABYTE = 10;

export function formatMegabytes(bytes: number): string {
  const tenths = Math.ceil((bytes / BYTES_PER_MEGABYTE) * TENTHS_PER_MEGABYTE);
  return `${tenths / TENTHS_PER_MEGABYTE} MB`;
}
