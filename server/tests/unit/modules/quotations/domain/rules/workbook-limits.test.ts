import { describe, expect, it } from "vitest";
import { formatMegabytes } from "../../../../../../src/modules/quotations/domain/rules/workbook-limits";

const MEGABYTE = 1024 * 1024;

describe("formatMegabytes", () => {
  it("writes whole megabytes without decimals", () => {
    expect(formatMegabytes(10 * MEGABYTE)).toBe("10 MB");
  });

  it("rounds up to a tenth, so a size over a limit never reads as the limit", () => {
    expect(formatMegabytes(10 * MEGABYTE + 1)).toBe("10.1 MB");
  });

  it("writes a small file in tenths of a megabyte", () => {
    expect(formatMegabytes(14_676)).toBe("0.1 MB");
  });
});
