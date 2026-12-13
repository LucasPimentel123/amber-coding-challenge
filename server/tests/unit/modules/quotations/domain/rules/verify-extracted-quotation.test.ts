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

describe("numeric evidence", () => {
  it("uses the declared locale on each row, including when the proposed magnitude is wrong", () => {
    const prices = worksheet("Prices", [
      cell("D1", "Number format"),
      cell("B2", "1.000"), cell("C2", "8,50"), cell("D2", "pt-BR"),
      cell("B3", "1.000"), cell("C3", "8.50"), cell("D3", "en-US"),
      cell("B4", "1 000"), cell("C4", "9,50"), cell("D4", "fr-FR"),
    ]);
    const [offer] = verify([prices], [scenario([
      line({ quantity: field("1000", "B2"), unitPrice: field("8.5", "C2") }),
      line({ quantity: field("1", "B3"), unitPrice: field("8.5", "C3") }),
      line({ quantity: field("1000", "B4"), unitPrice: field("9.5", "C4") }),
      line({ quantity: field("1", "B2") }),
      line({ quantity: field("1000", "B3") }),
    ])]).scenarios;
    expect(offer.lines).toMatchObject([
      { quantity: "1000", unitPrice: "8.5", issues: [] },
      { quantity: "1", unitPrice: "8.5", issues: [] },
      { quantity: "1000", unitPrice: "9.5", issues: [] },
      { quantity: null, issues: [{ code: "source_value_mismatch" }] },
      { quantity: null, issues: [{ code: "source_value_mismatch" }] },
    ]);
  });

  it("infers separators only within a contiguous column with consistent evidence", () => {
    const prices = worksheet("Prices", [
      cell("A1", "9,50"), cell("B1", "9.50"),
      cell("A2", "1.250"), cell("B2", "1.250"),
      cell("A3", "10,00"), cell("B3", "10,00"),
      cell("A5", "1.250"),
    ]);
    const [offer] = verify([prices], [scenario([
      line({ unitPrice: field("1250", "A2") }),
      line({ unitPrice: field("1.25", "A2") }),
      line({ unitPrice: field("1250", "B2") }),
      line({ unitPrice: field("1.25", "A5") }),
    ])]).scenarios;
    expect(offer.lines.map(({ unitPrice }) => unitPrice)).toEqual(["1250", null, null, null]);
  });

  it("does not treat a later SKU as a locale below a separate table", () => {
    const prices = worksheet("Prices", [
      cell("A1", "Locale"),
      cell("A2", "pt-BR"),
      cell("A4", "SKU"),
      cell("A5", "EN-US"),
      cell("B5", "1.000"),
    ]);
    const item = line({ quotedSku: field("EN-US", "A5"), quantity: field("1", "B5") });
    const [offer] = verify([prices], [scenario([item])]).scenarios;
    expect(offer.lines[0]).toMatchObject({
      quotedSku: "EN-US",
      quantity: null,
      issues: [{ field: "quantity", code: "source_value_mismatch" }],
    });
  });

  it("requires an independently verified total to resolve an ambiguous tier", () => {
    const prices = worksheet("Prices", [
      cell("A1", "1,000 pcs"), cell("B2", "8.50"), cell("C2", "8500"),
    ]);
    const tier = line({
      quantity: field("1000", "A1"),
      unitPrice: field("8.5", "B2"),
      quotedTotal: field("8500", "C2"),
    });
    const [offer] = verify([prices], [scenario([
      tier,
      { ...tier, quantity: field("1", "A1") },
      { ...tier, quotedTotal: field("8.5", "C2") },
      { ...tier, quotedTotal: null },
      { ...tier, quantity: field("1", "A1"), quotedTotal: field("8.5", "B2") },
      { ...tier, quantity: field("100", "A1"), unitPrice: field("85", "B2") },
    ])]).scenarios;
    expect(offer.lines.map(({ quantity }) => quantity)).toEqual(["1000", null, null, null, null, null]);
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

  it("excludes verified card details but keeps an uncited SKU and rejected evidence", () => {
    const cards = worksheet("Prices", [
      cell("B2", "S"), cell("B3", "Navy shirt"), cell("B4", "100 pcs"),
      cell("B5", "USD 8.50"), cell("B6", "M"), cell("B7", "L"),
    ]);
    const start = line({
      quotedSku: field("S", "B2"),
      description: field("Navy shirt", "B3"),
      quantity: field("100", "B4"),
      unitPrice: field("8.5", "B5"),
      quotedTotal: field("850", "B6"),
    });
    const end = line({ quotedSku: field("L", "B7") });
    const [offer] = verify([cards], [scenario([start, end])]).scenarios;
    expect(offer.issues).toMatchObject([
      { code: "possible_skipped_row", cells: [{ sheet: "Prices", cell: "B6" }] },
    ]);
  });

  it("keeps incomplete and total-like SKUs between pages of the same table", () => {
    const pages = worksheet("Prices", [
      cell("A1", "Ref"), cell("B1", "Amount"),
      cell("A2", "S"), cell("B2", "12"),
      cell("A3", "Subtotal"), { ...cell("B3", "12"), formula: "SUM(B2:B2)" },
      cell("A4", "Page 2 of 2"),
      cell("A5", "Ref"), cell("B5", "Amount"),
      cell("A6", "Subtotal-XL"), cell("A7", "M"),
      cell("A8", "L"),
    ]);
    const [offer] = verify([pages], [scenario([
      line({ quotedSku: field("S", "A2") }),
      line({ quotedSku: field("L", "A8") }),
    ])]).scenarios;
    expect(offer.issues.map(({ cells }) => cells[0].cell)).toEqual(["A6", "A7"]);
  });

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
