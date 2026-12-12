import { describe, expect, it } from "vitest";
import { parseCellAddress } from "../../../../../../src/modules/quotations/domain/rules/cell-address";
import { verifyExtractedQuotation } from "../../../../../../src/modules/quotations/domain/rules/verify-extracted-quotation";
import type {
  ExtractedLine,
  ExtractedQuotation,
  ExtractedScenario,
} from "../../../../../../src/modules/quotations/domain/types/extracted-quotation";
import type {
  Cell,
  Worksheet,
} from "../../../../../../src/modules/quotations/domain/types/workbook";

function cell(address: string, value: string): Cell {
  const position = parseCellAddress(address);
  if (!position) throw new Error(`Invalid cell ${address}`);
  return {
    ...position,
    address,
    kind: "string",
    value,
    text: value,
    formula: null,
    numberFormat: null,
  };
}

function worksheet(name: string, cells: Cell[]): Worksheet {
  return {
    name,
    cells,
    visibility: "visible",
    hiddenColumns: [],
    hiddenRows: [],
    mergedRanges: [],
  };
}

function field(value: string, cell: string, sheet = "Prices") {
  return { value, cells: [{ sheet, cell }] };
}

function line(overrides: Partial<ExtractedLine>): ExtractedLine {
  return {
    quotedSku: null,
    description: null,
    quantity: null,
    unitPrice: null,
    discountPercent: null,
    quotedTotal: null,
    ...overrides,
  };
}

function scenario(lines: ExtractedLine[]): ExtractedScenario {
  return {
    label: null,
    currency: null,
    leadTime: null,
    paymentTerms: null,
    quotedTotal: null,
    lines,
  };
}

function verify(worksheets: Worksheet[], scenarios: ExtractedScenario[]) {
  return verifyExtractedQuotation({
    workbook: { worksheets },
    quotation: { supplierName: null, quotedOn: null, scenarios },
  });
}

describe("verifyExtractedQuotation", () => {
  it("keeps an empty extraction empty", () => {
    expect(verify([worksheet("Terms", [cell("A1", "Notes")])], [])).toEqual({
      supplierName: null,
      quotedOn: null,
      scenarios: [],
      issues: [],
      sourceCells: {},
    });
  });

  it("rejects unsupported values at their own level and keeps valid fields and input intact", () => {
    const prices = worksheet("Prices", [
      cell("A1", "Acme"),
      cell("A2", "USD"),
      cell("A3", "ABC"),
      cell("B3", "10.5"),
      { ...cell("C3", ""), kind: "error", value: "#DIV/0!" },
      { ...cell("D3", ""), kind: "missing", value: null, formula: "B3*10" },
    ]);
    const quotation: ExtractedQuotation = {
      supplierName: field("Other", "A1"),
      quotedOn: null,
      scenarios: [
        {
          ...scenario([
            line({
              quotedSku: field("ABC", "A3"),
              quantity: field("10.50", "B3"),
              unitPrice: field("10", "C3"),
              quotedTotal: field("105", "D3"),
            }),
          ]),
          label: field("Offer", "Z1"),
          currency: field("USD", "A2", "prices"),
        },
      ],
    };
    const original = structuredClone(quotation);
    const result = verifyExtractedQuotation({ workbook: { worksheets: [prices] }, quotation });
    expect(quotation).toEqual(original);
    expect(result.supplierName).toBeNull();
    expect(result.sourceCells).toEqual({});
    expect(result.issues).toMatchObject([
      {
        code: "source_value_mismatch",
        field: "supplierName",
        cells: quotation.supplierName?.cells,
      },
    ]);
    const [offer] = result.scenarios;
    expect(offer.issues).toMatchObject([
      { code: "source_cell_not_found", field: "label" },
      { code: "source_cell_not_found", field: "currency" },
    ]);
    expect(offer.lines[0]).toMatchObject({
      quotedSku: "ABC",
      quantity: "10.50",
      unitPrice: null,
      quotedTotal: null,
      issues: [
        { code: "source_cell_unusable", field: "unitPrice" },
        { code: "source_cell_unusable", field: "quotedTotal" },
      ],
    });
    expect(offer.lines[0].sourceCells).toEqual({
      quotedSku: [{ sheet: "Prices", cell: "A3" }],
      quantity: [{ sheet: "Prices", cell: "B3" }],
    });
  });

  it("checks every citation even when the first one supports the extracted value", () => {
    const prices = worksheet("Prices", [cell("A1", "10"), cell("A2", "11")]);
    const first = { sheet: "Prices", cell: "A1" };
    const lines = ["A2", "A3"].map((cell) =>
      line({
        unitPrice: { value: "10", cells: [first, { sheet: "Prices", cell }] },
      }),
    );
    const [offer] = verify([prices], [scenario(lines)]).scenarios;
    expect(offer.lines).toMatchObject([
      { unitPrice: null, issues: [{ code: "source_value_mismatch" }] },
      { unitPrice: null, issues: [{ code: "source_cell_not_found" }] },
    ]);
  });
});

describe("row coverage", () => {
  const prices = worksheet("Prices", [
    cell("B1", "Price - Qty 1000"),
    cell("A8", "Before"),
    cell("A9", "ABC"),
    cell("A10", "ABC"),
    cell("C10", "Description"),
    cell("A11", "DEF"),
    cell("B12", "30"),
    cell("A13", "  "),
    cell("C15", "Last"),
    cell("A16", "After"),
  ]);
  const first = line({ quotedSku: field("ABC", "A9"), quantity: field("1000", "B1") });
  const last = line({ description: field("Last", "C15") });

  it("flags only internal gaps with identifiers, once per row, without adding products", () => {
    const [offer] = verify([prices], [scenario([first, last])]).scenarios;
    expect(offer.lines).toHaveLength(2);
    expect(offer.issues).toMatchObject([
      {
        code: "possible_skipped_row",
        field: null,
        cells: [
          { sheet: "Prices", cell: "A10" },
          { sheet: "Prices", cell: "C10" },
        ],
      },
      { code: "possible_skipped_row", cells: [{ sheet: "Prices", cell: "A11" }] },
    ]);
  });

  it("checks each scenario independently and counts repeated SKUs and incomplete lines", () => {
    const duplicate = line({ quotedSku: field("ABC", "A10") });
    const next = line({ quotedSku: field("DEF", "A11") });
    const offers = [scenario([first, duplicate, next, last]), scenario([first, next, last])];
    const [complete, partial] = verify([prices], offers).scenarios;
    expect(complete.issues).toEqual([]);
    expect(partial.issues).toMatchObject([{ code: "possible_skipped_row" }]);
  });

  it("prefers the SKU and falls back to the description only for an unverified SKU", () => {
    const both = line({ ...first, description: field("Before", "A8") });
    const invalid = line({ ...last, quotedSku: field("Wrong", "A11") });
    const [offer] = verify([prices], [scenario([both, invalid])]).scenarios;
    expect(offer.lines[1].issues).toMatchObject([{ field: "quotedSku" }]);
    expect(offer.issues.map((issue) => issue.cells[0].cell)).toEqual(["A10", "A11"]);
  });

  it("never combines worksheets, unverified references or shared quantities to set bounds", () => {
    const other = worksheet("Other", [cell("A15", "XYZ")]);
    const invalid = line({ quotedSku: field("Wrong", "A16") });
    const otherLine = line({ quotedSku: field("XYZ", "A15", "Other") });
    const [offer] = verify([prices, other], [scenario([first, invalid, otherLine])]).scenarios;
    expect(offer.issues).toEqual([]);
  });
});
