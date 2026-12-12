import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { toExtractableWorkbook } from "../../../../../../src/modules/quotations/domain/rules/extractable-workbook";
import type {
  Cell,
  Workbook,
} from "../../../../../../src/modules/quotations/domain/types/workbook";
import XlsxWorkbookReader from "../../../../../../src/modules/quotations/infrastructure/xlsx/xlsx-workbook-reader";

// The challenge's sample files are git-ignored; mount their folder and point this variable at it.
const samplesDir = process.env.SAMPLE_QUOTATIONS_DIR;
const reader = new XlsxWorkbookReader();

function readSample(fileName: string): Workbook {
  if (!samplesDir) throw new Error("SAMPLE_QUOTATIONS_DIR is not set");
  return reader.read({ content: readFileSync(join(samplesDir, fileName)) });
}

function cellAt({
  workbook,
  sheet,
  address,
}: {
  workbook: Workbook;
  sheet: string;
  address: string;
}): Cell | undefined {
  return workbook.worksheets
    .find(({ name }) => name === sheet)
    ?.cells.find((cell) => cell.address === address);
}

describe.skipIf(!samplesDir)("sample quotations", () => {
  it.each(["quotation_1.xlsx", "quotation_2.xlsx", "quotation_3.xlsx", "quotation_4.xlsx"])(
    "reads %s with nothing hidden",
    (fileName) => {
      expect(toExtractableWorkbook(readSample(fileName)).issues).toEqual([]);
    },
  );

  it("reads quotation_1: the date, the merged ranges and the formulas of the stacked blocks", () => {
    const workbook = readSample("quotation_1.xlsx");
    const sheet = "Purchase order";

    expect(workbook.worksheets.map(({ name }) => name)).toEqual([sheet]);
    expect(workbook.worksheets[0]?.mergedRanges).toHaveLength(23);
    expect(cellAt({ workbook, sheet, address: "B11" })).toMatchObject({
      kind: "date",
      value: "2026-01-01",
    });
    expect(cellAt({ workbook, sheet, address: "G20" })).toMatchObject({
      value: 8.45,
      text: "8.45",
    });
    expect(cellAt({ workbook, sheet, address: "H18" })).toMatchObject({
      value: 5245,
      text: "$5,245.00",
      formula: "PRODUCT(F18,G18)",
    });
    expect(cellAt({ workbook, sheet, address: "F37" })).toMatchObject({ value: 5000 });
    expect(Math.max(...(workbook.worksheets[0]?.cells.map(({ row }) => row) ?? []))).toBe(56);
  });

  it("reads quotation_2: quantities inside the headers and the missing prices", () => {
    const workbook = readSample("quotation_2.xlsx");

    expect(cellAt({ workbook, sheet: "Sheet1", address: "B1" })?.value).toBe(
      "Unit FOB Price - Qty 1000",
    );
    expect(cellAt({ workbook, sheet: "Sheet1", address: "A12" })?.value).toBe("0PP027-FNV-28-30");
    expect(cellAt({ workbook, sheet: "Sheet1", address: "C14" })).toBeUndefined();
    expect(cellAt({ workbook, sheet: "Sheet1", address: "B29" })?.value).toBe("90 days");
  });

  it("reads quotation_3: one worksheet per scenario", () => {
    const workbook = readSample("quotation_3.xlsx");

    expect(workbook.worksheets.map(({ name }) => name)).toEqual(["Quote 1", "Quote 2"]);
    expect(cellAt({ workbook, sheet: "Quote 1", address: "F9" })).toMatchObject({
      value: 42750,
      formula: "C9*D9*(1-E9*0.01)",
    });
    expect(cellAt({ workbook, sheet: "Quote 2", address: "F9" })?.value).toBe(202500);
  });

  it("reads quotation_4: labels in Chinese and the total formula", () => {
    const workbook = readSample("quotation_4.xlsx");

    expect(cellAt({ workbook, sheet: "Sheet1", address: "A5" })?.value).toBe("币种：美元（USD");
    expect(cellAt({ workbook, sheet: "Sheet1", address: "E32" })).toMatchObject({
      value: 747283,
      formula: "SUM(E9:E31)",
    });
  });
});
