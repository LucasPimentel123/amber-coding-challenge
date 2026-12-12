import { describe, expect, it } from "vitest";
import QuotationExtractionService from "../../../../../../src/modules/quotations/application/services/quotation-extraction.service";
import WorkbookIntakeService from "../../../../../../src/modules/quotations/application/services/workbook-intake.service";
import type { ExtractedQuotation } from "../../../../../../src/modules/quotations/domain/types/extracted-quotation";
import XlsxWorkbookReader from "../../../../../../src/modules/quotations/infrastructure/xlsx/xlsx-workbook-reader";
import { LlmException } from "../../../../../../src/shared/exceptions/llm.exception";
import { buildXlsx, number, text } from "../../../../../unit/__factories__/xlsx.factories";
import FakeLlmService from "../../../../__fakes__/llm.fakes";

const intake = new WorkbookIntakeService({ workbookReader: new XlsxWorkbookReader() });
const { workbook } = intake.load({
  content: buildXlsx({
    sheets: [
      { name: "Terms", cells: [text("A1", "工厂名称: Acme"), text("B1", "4-6 weeks after deposit")] },
      {
        name: "Prices",
        cells: [
          text("A1", "SKU"),
          text("B1", "Price for 1000"),
          text("C1", "Price for 5000"),
          text("A2", "0PP027-FNV"),
          number("B2", 12.5),
        ],
      },
      { name: "Old", state: "hidden", cells: [text("A1", "obsolete quote")] },
    ],
  }),
});

const line = {
  quotedSku: { value: "0PP027-FNV", cells: [{ sheet: "Prices", cell: "A2" }] },
  description: null,
  quantity: { value: "1000", cells: [{ sheet: "Prices", cell: "B1" }] },
  unitPrice: { value: "12.5", cells: [{ sheet: "Prices", cell: "B2" }] },
  discountPercent: null,
  quotedTotal: null,
};

const terms = {
  label: null,
  currency: null,
  paymentTerms: null,
  leadTime: { value: "4-6 weeks after deposit", cells: [{ sheet: "Terms", cell: "B1" }] },
  quotedTotal: null,
};

const quotation: ExtractedQuotation = {
  supplierName: { value: "Acme", cells: [{ sheet: "Terms", cell: "A1" }] },
  quotedOn: null,
  scenarios: [
    { ...terms, lines: [line] },
    {
      ...terms,
      lines: [
        {
          ...line,
          quantity: { value: "5000", cells: [{ sheet: "Prices", cell: "C1" }] },
          unitPrice: null,
        },
      ],
    },
  ],
};

describe("QuotationExtractionService", () => {
  it("sends all visible sheets once and keeps shared sources and incomplete lines", async () => {
    const llm = new FakeLlmService({ answers: [quotation] });
    const service = new QuotationExtractionService({ llm });

    expect(await service.extract({ workbook })).toEqual(quotation);
    expect(llm.requests).toHaveLength(1);
    const [request] = llm.requests;
    expect(JSON.parse(request.input)).toEqual(workbook);
    expect(request.input).not.toContain("obsolete quote");
    expect(request.instructions).not.toContain("Acme");
  });

  it.each([
    ["omitted field", undefined],
    ["missing source", { value: "12.5", cells: [] }],
    ["invalid address", { value: "12.5", cells: [{ sheet: "Prices", cell: "B0" }] }],
    ["formatted price", { ...line.unitPrice, value: "$12.50" }],
  ])("rejects an invalid price response (%s)", async (_, unitPrice) => {
    const answer = { ...quotation, scenarios: [{ ...terms, lines: [{ ...line, unitPrice }] }] };
    const llm = new FakeLlmService({ answers: [answer] });
    const service = new QuotationExtractionService({ llm });

    const result = service.extract({ workbook });
    await expect(result).rejects.toBeInstanceOf(LlmException);
    await expect(result).rejects.toMatchObject({ reason: "invalid_output" });
  });

  it("propagates an incomplete response instead of returning a partial quotation", async () => {
    const error = new LlmException({ reason: "incomplete", message: "Output limit reached" });
    const llm = new FakeLlmService({ answers: [error] });
    const service = new QuotationExtractionService({ llm });

    await expect(service.extract({ workbook })).rejects.toBe(error);
    expect(llm.requests).toHaveLength(1);
  });
});
