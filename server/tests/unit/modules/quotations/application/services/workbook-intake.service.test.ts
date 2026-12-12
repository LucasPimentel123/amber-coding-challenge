import { describe, expect, it } from "vitest";
import WorkbookIntakeService from "../../../../../../src/modules/quotations/application/services/workbook-intake.service";
import { HIDDEN_CONTENT_SKIPPED } from "../../../../../../src/modules/quotations/domain/rules/extractable-workbook";
import XlsxWorkbookReader from "../../../../../../src/modules/quotations/infrastructure/xlsx/xlsx-workbook-reader";
import { buildXlsx, number, text } from "../../../../__factories__/xlsx.factories";
import { unreadableFileThrownBy } from "../../../../support/thrown-by";

const service = new WorkbookIntakeService({ workbookReader: new XlsxWorkbookReader() });

describe("WorkbookIntakeService", () => {
  it("reads the visible content of a file and reports what was hidden", () => {
    const content = buildXlsx({
      sheets: [
        {
          name: "Quote",
          cells: [text("A1", "SKU"), number("B1", 45), text("A2", "old price")],
          hiddenRows: [2],
        },
        { name: "Costs", state: "hidden", cells: [number("A1", 12)] },
      ],
    });

    const { workbook, issues } = service.load({ content });

    expect(
      workbook.worksheets.map(({ name, cells }) => ({
        name,
        cells: cells.map(({ address }) => address),
      })),
    ).toEqual([{ name: "Quote", cells: ["A1", "B1"] }]);
    expect(issues.map(({ code, cells }) => ({ code, cells }))).toEqual([
      { code: HIDDEN_CONTENT_SKIPPED, cells: [] },
      { code: HIDDEN_CONTENT_SKIPPED, cells: [{ sheet: "Quote", cell: "A2" }] },
    ]);
  });

  it("rejects a workbook with no data", () => {
    const content = buildXlsx({ sheets: [{ name: "Sheet1", cells: [] }] });

    expect(unreadableFileThrownBy(() => service.load({ content })).reason).toBe("empty");
  });
});
