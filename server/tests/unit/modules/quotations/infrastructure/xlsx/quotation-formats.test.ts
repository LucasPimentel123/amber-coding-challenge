import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import WorkbookIntakeService from "../../../../../../src/modules/quotations/application/services/workbook-intake.service";
import { indexWorkbook } from "../../../../../../src/modules/quotations/domain/rules/workbook-index";
import XlsxWorkbookReader from "../../../../../../src/modules/quotations/infrastructure/xlsx/xlsx-workbook-reader";
import { samples } from "../../../../../evals/modules/quotations/expected";
import { formatCases, formatsDir, readFormat } from "../../../../../evals/modules/quotations/format-cases";

const intake = new WorkbookIntakeService({ workbookReader: new XlsxWorkbookReader() });

it("has one eval for each checked-in workbook", () => {
  const files = readdirSync(formatsDir).filter((name) => name.endsWith(".xlsx"));
  const cases = [...Object.keys(samples), ...formatCases.map(({ name }) => name)];
  expect(cases.sort()).toEqual(files.sort());
});

it.each(formatCases)("reads the visible source cells in $name", ({ name, expected }) => {
  const { workbook } = intake.load({ content: readFormat({ name }) });
  const index = indexWorkbook({ workbook });
  for (const { sheet, lines } of expected.scenarios) {
    const cells = index.get(sheet);
    for (const { cell, quotedSku, sources } of lines) {
      expect(cells?.get(cell)?.text, `${sheet}!${cell}`).toBe(quotedSku);
      for (const address of Object.values(sources)) {
        if (address) expect(cells?.has(address), `${sheet}!${address}`).toBe(true);
      }
    }
  }
});

it("preserves the three distinct formula cache states", () => {
  const content = readFormat({ name: "15-formula-variants.xlsx" });
  const { workbook } = intake.load({ content });
  const cells = indexWorkbook({ workbook }).get("Offer");
  expect(cells?.get("C5")).toMatchObject({ kind: "number", formula: "17/2", value: 8.5 });
  expect(cells?.get("C6")).toMatchObject({ kind: "missing", formula: "18/2", value: null });
  expect(cells?.get("C7")).toMatchObject({ kind: "error", value: "#REF!" });
});

it("keeps historical prices out of the extraction input", () => {
  const content = readFormat({ name: "16-hidden-history.xlsx" });
  const { workbook } = intake.load({ content });
  expect(workbook.worksheets.map(({ name }) => name)).toEqual(["Offer"]);
  expect(workbook.worksheets[0].cells.some(({ column }) => column === 5)).toBe(false);
});
