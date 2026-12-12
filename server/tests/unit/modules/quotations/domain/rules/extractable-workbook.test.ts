import { describe, expect, it } from "vitest";
import { parseCellAddress } from "../../../../../../src/modules/quotations/domain/rules/cell-address";
import {
  HIDDEN_CONTENT_SKIPPED,
  toExtractableWorkbook,
} from "../../../../../../src/modules/quotations/domain/rules/extractable-workbook";
import { WORKBOOK_LIMITS } from "../../../../../../src/modules/quotations/domain/rules/workbook-limits";
import type {
  Cell,
  Worksheet,
} from "../../../../../../src/modules/quotations/domain/types/workbook";
import { unreadableFileThrownBy } from "../../../../support/thrown-by";

function cell(address: string, value = `value of ${address}`): Cell {
  const position = parseCellAddress(address);
  if (!position) throw new Error(`Invalid address in test: ${address}`);
  return {
    kind: "string",
    value,
    address,
    ...position,
    text: value,
    numberFormat: null,
    formula: null,
  };
}

function worksheet(overrides: Partial<Worksheet> & Pick<Worksheet, "name">): Worksheet {
  return {
    visibility: "visible",
    hiddenRows: [],
    hiddenColumns: [],
    mergedRanges: [],
    cells: [],
    ...overrides,
  };
}

describe("toExtractableWorkbook", () => {
  it("keeps a workbook with nothing hidden as it is, with no issues", () => {
    const workbook = {
      worksheets: [
        worksheet({ name: "Quote 1", cells: [cell("A1"), cell("B2")], mergedRanges: ["A1:B1"] }),
        worksheet({ name: "Quote 2", cells: [cell("A1")] }),
      ],
    };

    expect(toExtractableWorkbook(workbook)).toEqual({ workbook, issues: [] });
  });

  it.each(["hidden", "veryHidden"] as const)(
    "leaves out a %s worksheet and says so",
    (visibility) => {
      const workbook = {
        worksheets: [
          worksheet({ name: "Quote", cells: [cell("A1")] }),
          worksheet({ name: "Costs", visibility, cells: [cell("B5", "12.5")] }),
        ],
      };

      const { workbook: extractable, issues } = toExtractableWorkbook(workbook);

      expect(extractable.worksheets.map(({ name }) => name)).toEqual(["Quote"]);
      expect(issues).toEqual([
        {
          code: HIDDEN_CONTENT_SKIPPED,
          field: null,
          message: 'Worksheet "Costs" is hidden and was not read.',
          cells: [],
        },
      ]);
    },
  );

  it("leaves out an empty hidden worksheet without an issue", () => {
    const workbook = {
      worksheets: [
        worksheet({ name: "Quote", cells: [cell("A1")] }),
        worksheet({ name: "Blank", visibility: "hidden" }),
      ],
    };

    expect(toExtractableWorkbook(workbook).issues).toEqual([]);
  });

  it("leaves out the cells of hidden rows and columns and lists them in the issue", () => {
    const workbook = {
      worksheets: [
        worksheet({
          name: "Quote",
          hiddenRows: [3, 4],
          hiddenColumns: [5],
          cells: [cell("A1"), cell("A3"), cell("D2"), cell("E2"), cell("F4")],
        }),
      ],
    };

    const { workbook: extractable, issues } = toExtractableWorkbook(workbook);

    expect(extractable.worksheets[0]).toMatchObject({
      hiddenRows: [],
      hiddenColumns: [],
      cells: [cell("A1"), cell("D2")],
    });
    expect(issues).toEqual([
      {
        code: HIDDEN_CONTENT_SKIPPED,
        field: null,
        message: 'Worksheet "Quote" has data in hidden rows 3, 4 and column E, which was not read.',
        cells: [
          { sheet: "Quote", cell: "A3" },
          { sheet: "Quote", cell: "E2" },
          { sheet: "Quote", cell: "F4" },
        ],
      },
    ]);
  });

  it("only names the hidden rows and columns that had data", () => {
    const workbook = {
      worksheets: [
        worksheet({
          name: "Quote",
          hiddenRows: [2, 9],
          hiddenColumns: [3],
          cells: [cell("A1"), cell("A2")],
        }),
      ],
    };

    expect(toExtractableWorkbook(workbook).issues[0]?.message).toBe(
      'Worksheet "Quote" has data in hidden row 2, which was not read.',
    );
  });

  it("raises no issue for hidden rows and columns without data", () => {
    const workbook = {
      worksheets: [
        worksheet({ name: "Quote", hiddenRows: [7], hiddenColumns: [8], cells: [cell("A1")] }),
      ],
    };

    expect(toExtractableWorkbook(workbook).issues).toEqual([]);
  });

  it("drops the merged ranges that start in a hidden cell", () => {
    const workbook = {
      worksheets: [
        worksheet({
          name: "Quote",
          hiddenRows: [3],
          mergedRanges: ["A1:B1", "A3:C3", "B2:B4"],
          cells: [cell("A1")],
        }),
      ],
    };

    expect(toExtractableWorkbook(workbook).workbook.worksheets[0]?.mergedRanges).toEqual([
      "A1:B1",
      "B2:B4",
    ]);
  });

  it("rejects a workbook with no data", () => {
    const error = unreadableFileThrownBy(() =>
      toExtractableWorkbook({
        worksheets: [worksheet({ name: "Sheet1" }), worksheet({ name: "Sheet2" })],
      }),
    );

    expect(error.reason).toBe("empty");
    expect(error.message).toBe("The file has no data.");
  });

  it("rejects a workbook whose data is all hidden, and says it is hidden", () => {
    const error = unreadableFileThrownBy(() =>
      toExtractableWorkbook({
        worksheets: [
          worksheet({ name: "Cover" }),
          worksheet({ name: "Quote", visibility: "hidden", cells: [cell("A1")] }),
          worksheet({ name: "Notes", hiddenColumns: [1], cells: [cell("A1")] }),
        ],
      }),
    );

    expect(error.reason).toBe("empty");
    expect(error.message).toContain("only has data in hidden worksheets, rows or columns");
  });

  it("accepts exactly the cell limit across worksheets", () => {
    const half = WORKBOOK_LIMITS.maxCells / 2;
    const workbook = {
      worksheets: [
        worksheet({
          name: "A",
          cells: Array.from({ length: half }, (_, index) => cell(`A${index + 1}`)),
        }),
        worksheet({
          name: "B",
          cells: Array.from({ length: half }, (_, index) => cell(`A${index + 1}`)),
        }),
      ],
    };

    expect(() => toExtractableWorkbook(workbook)).not.toThrow();
  });

  it("rejects one visible cell over the limit", () => {
    const cells = Array.from({ length: WORKBOOK_LIMITS.maxCells + 1 }, (_, index) =>
      cell(`A${index + 1}`),
    );

    const error = unreadableFileThrownBy(() =>
      toExtractableWorkbook({ worksheets: [worksheet({ name: "Quote", cells })] }),
    );

    expect(error.reason).toBe("too_large");
    expect(error.message).toBe("The file has 10,001 cells with data; the limit is 10,000.");
  });

  it("counts only the visible cells against the limit", () => {
    const cells = Array.from({ length: WORKBOOK_LIMITS.maxCells + 1 }, (_, index) =>
      cell(`A${index + 1}`),
    );
    const workbook = {
      worksheets: [
        worksheet({ name: "Quote", cells: [cell("A1")] }),
        worksheet({ name: "Archive", visibility: "hidden", cells }),
      ],
    };

    expect(() => toExtractableWorkbook(workbook)).not.toThrow();
  });
});
