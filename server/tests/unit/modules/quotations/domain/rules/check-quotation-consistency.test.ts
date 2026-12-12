import { describe, expect, it } from "vitest";
import { checkQuotationConsistency } from "../../../../../../src/modules/quotations/domain/rules/check-quotation-consistency";
import type { QuotationIssue } from "../../../../../../src/modules/quotations/domain/types/quotation-issue";
import type {
  VerifiedLine,
  VerifiedQuotation,
  VerifiedScenario,
} from "../../../../../../src/modules/quotations/domain/types/verified-quotation";

function cells(cell: string) {
  return [{ sheet: "Sheet1", cell }];
}

function line(overrides: Partial<VerifiedLine> = {}): VerifiedLine {
  return {
    quotedSku: "ABC007-SRD-XS",
    description: null,
    quantity: "350",
    unitPrice: "78.50",
    discountPercent: null,
    quotedTotal: null,
    sourceCells: { quotedSku: cells("A10"), quantity: cells("C10"), unitPrice: cells("D10") },
    issues: [],
    ...overrides,
  };
}

function scenario(overrides: Partial<VerifiedScenario> = {}): VerifiedScenario {
  return {
    label: null,
    currency: "USD",
    paymentTerms: "40/60",
    leadTime: "60 days",
    quotedTotal: null,
    sourceCells: {},
    issues: [],
    lines: [line()],
    ...overrides,
  };
}

function quotation(scenarios: VerifiedScenario[]): VerifiedQuotation {
  return {
    supplierName: "Prestige Manufacturing Co., Ltd.",
    quotedOn: null,
    sourceCells: {},
    issues: [],
    scenarios,
  };
}

function checkScenario(overrides: Partial<VerifiedScenario>) {
  return checkQuotationConsistency({ quotation: quotation([scenario(overrides)]) }).scenarios[0];
}

function rejected(field: string): QuotationIssue {
  return { field, code: "source_value_mismatch", message: "Value rejected.", cells: cells("B1") };
}

describe("checkQuotationConsistency", () => {
  it("reports missing terms at their own level and locates incomplete lines by SKU or description", () => {
    const input = quotation([
      scenario({
        currency: null,
        paymentTerms: null,
        leadTime: null,
        lines: [
          line({ unitPrice: null, sourceCells: { quotedSku: cells("A14") } }),
          line({
            quotedSku: null,
            quantity: null,
            description: "Cap",
            sourceCells: { description: cells("B15") },
          }),
        ],
      }),
    ]);
    input.supplierName = null;
    const original = structuredClone(input);
    const checked = checkQuotationConsistency({ quotation: input });
    expect(input).toEqual(original);
    expect(checked.issues).toMatchObject([
      { field: "supplierName", code: "missing_supplier", cells: [] },
    ]);
    const [offer] = checked.scenarios;
    expect(offer.issues).toMatchObject([
      { field: "paymentTerms", code: "missing_payment_terms" },
      { field: "leadTime", code: "missing_lead_time" },
      { field: "currency", code: "missing_currency" },
    ]);
    expect(offer.lines[0].issues).toMatchObject([
      { field: "unitPrice", code: "missing_unit_price", cells: cells("A14") },
    ]);
    expect(offer.lines[1].issues).toMatchObject([
      { field: "quantity", code: "missing_quantity", cells: cells("B15") },
    ]);
  });

  it("keeps both items with missing prices in the second offer from quotation_2", () => {
    const items = [
      line({
        quotedSku: "OJ3008-SRD-XL",
        quantity: "1000",
        unitPrice: "60",
        sourceCells: { quotedSku: cells("A14") },
      }),
      line({
        quotedSku: "OPP012-OBS-32-28",
        quantity: "1000",
        unitPrice: "15",
        sourceCells: { quotedSku: cells("A15") },
      }),
    ];
    const input = quotation([
      scenario({ lines: items }),
      scenario({ lines: items.map((item) => ({ ...item, quantity: "5000", unitPrice: null })) }),
    ]);
    const [first, second] = checkQuotationConsistency({ quotation: input }).scenarios;
    expect(first).toEqual(input.scenarios[0]);
    expect(second.issues).toEqual([]);
    expect(second.lines.map((item) => item.issues)).toMatchObject([
      [{ code: "missing_unit_price", cells: cells("A14") }],
      [{ code: "missing_unit_price", cells: cells("A15") }],
    ]);
  });

  it("keeps verification issues without reporting rejected fields as missing or assuming a rejected discount is zero", () => {
    const input = quotation([
      scenario({
        currency: null,
        issues: [rejected("currency")],
        quotedTotal: "10",
        lines: [
          line({ unitPrice: null, issues: [rejected("unitPrice")], quotedTotal: "10" }),
          line({ quotedSku: "B", issues: [rejected("discountPercent")], quotedTotal: "12" }),
        ],
      }),
    ]);
    input.supplierName = null;
    input.issues = [rejected("supplierName")];
    expect(checkQuotationConsistency({ quotation: input })).toEqual(input);
  });

  it("flags a fractional quantity from quotation_4 without changing the fields or disputing a valid total", () => {
    const item = line({
      quantity: "78.50",
      unitPrice: "350",
      quotedTotal: "27475",
      sourceCells: { quantity: cells("D10"), unitPrice: cells("C10"), quotedTotal: cells("E10") },
    });
    const checked = checkScenario({ paymentTerms: null, lines: [item], quotedTotal: "27475" });
    expect(checked.issues).toMatchObject([{ code: "missing_payment_terms" }]);
    expect(checked.lines[0]).toMatchObject({
      ...item,
      issues: [{ code: "fractional_quantity", field: "quantity", cells: cells("D10") }],
    });
  });

  it("allows absent totals and whole decimal quantities, including zero", () => {
    const input = quotation([scenario({ lines: [line({ quantity: "0.000", unitPrice: "0" })] })]);
    expect(checkQuotationConsistency({ quotation: input })).toEqual(input);
  });

  it.each(["2.01", "2.02"])(
    "accepts a scenario total of %s with two lines worth 1.005 each",
    (quotedTotal) => {
      const item = { quantity: "3", unitPrice: "0.335", quotedTotal: "1.01" };
      const input = quotation([
        scenario({ quotedTotal, lines: [line(item), line({ ...item, quotedSku: "B" })] }),
      ]);
      expect(checkQuotationConsistency({ quotation: input })).toEqual(input);
    },
  );

  it("rounds discounted lines without quoted totals before adding them as an alternative", () => {
    const item = { quantity: "7", unitPrice: "12.99", discountPercent: "3" };
    const lines = ["A", "B", "C"].map((quotedSku) => line({ ...item, quotedSku }));
    expect(checkScenario({ lines, quotedTotal: "264.60" }).issues).toEqual([]);
    expect(checkScenario({ lines, quotedTotal: "264.61" }).issues).toEqual([]);
    expect(checkScenario({ lines, quotedTotal: "264.62" }).issues).toMatchObject([
      { code: "total_mismatch" },
    ]);
  });

  it("flags an incorrect line total only on the line when the scenario adds up", () => {
    const checked = checkScenario({
      quotedTotal: "102",
      lines: [
        line({ quantity: "4", unitPrice: "25", discountPercent: "12.5", quotedTotal: "100" }),
        line({ quotedSku: "B", quantity: "2", unitPrice: "1" }),
      ],
    });
    expect(checked.lines[0].issues).toMatchObject([{ code: "total_mismatch" }]);
    expect(checked.issues).toEqual([]);
  });

  it("checks both quoted totals against discounted amounts, even when a line has no total", () => {
    const checked = checkScenario({
      quotedTotal: "103",
      sourceCells: { quotedTotal: cells("F32") },
      lines: [
        line({
          quantity: "4",
          unitPrice: "25",
          discountPercent: "12.5",
          quotedTotal: "100",
          sourceCells: { quotedTotal: cells("F9") },
        }),
        line({ quotedSku: "B", quantity: "2", unitPrice: "1" }),
      ],
    });
    expect(checked.lines[0].issues).toMatchObject([
      {
        code: "total_mismatch",
        field: "quotedTotal",
        cells: cells("F9"),
        message: expect.stringContaining("87.50"),
      },
    ]);
    expect(checked.lines[1].issues).toEqual([]);
    expect(checked.issues).toMatchObject([
      {
        code: "total_mismatch",
        field: "quotedTotal",
        cells: cells("F32"),
        message: expect.stringContaining("89.50"),
      },
    ]);
  });

  it("skips an incomplete scenario total while still checking complete lines", () => {
    const checked = checkScenario({
      quotedTotal: "100",
      lines: [
        line({ quantity: null, quotedTotal: "99" }),
        line({ quotedSku: "B", quotedTotal: "1" }),
      ],
    });
    expect(checked.issues).toEqual([]);
    expect(checked.lines[0].issues).toMatchObject([{ code: "missing_quantity" }]);
    expect(checked.lines[1].issues).toMatchObject([{ code: "total_mismatch" }]);
  });

  it.each([
    ["USD", "1200", "19.99", "23987.999999999996"],
    ["USD", "3", "0.335", "1.01"],
    ["JPY", "1", "50.4", "50"],
    ["KWD", "2", "1.001", "2.002"],
  ])(
    "compares %s amounts at currency precision (%s × %s)",
    (currency, quantity, unitPrice, quotedTotal) => {
      const input = quotation([
        scenario({ currency, quotedTotal, lines: [line({ quantity, unitPrice, quotedTotal })] }),
      ]);
      expect(checkQuotationConsistency({ quotation: input })).toEqual(input);
    },
  );

  it("detects a discrepancy of one minor unit beyond floating-point precision", () => {
    const checked = checkScenario({
      currency: "KWD",
      lines: [
        line({
          quantity: "1",
          unitPrice: "9007199254740992.002",
          quotedTotal: "9007199254740992.001",
        }),
      ],
    });
    expect(checked.lines[0].issues).toMatchObject([{ code: "total_mismatch" }]);
  });

  it("marks every occurrence of a repeated SKU only in its own scenario and ignores absent SKUs", () => {
    const input = quotation([
      scenario({
        lines: [
          line(),
          line({ sourceCells: { quotedSku: cells("A11") } }),
          line({ quotedSku: null }),
          line({ quotedSku: null }),
        ],
      }),
      scenario(),
    ]);
    const [first, second] = checkQuotationConsistency({ quotation: input }).scenarios;
    expect(first.issues).toEqual([]);
    expect(first.lines.map((item) => item.issues)).toMatchObject([
      [{ code: "duplicate_sku", field: "quotedSku", cells: cells("A10") }],
      [{ code: "duplicate_sku", field: "quotedSku", cells: cells("A11") }],
      [],
      [],
    ]);
    expect(second).toEqual(input.scenarios[1]);
  });

  it("finds items absent from any scenario regardless of order, quantity or price", () => {
    const a = line({ quotedSku: "A" });
    const b = line({ quotedSku: "B", sourceCells: { quotedSku: cells("A12") } });
    const input = quotation([
      scenario({ lines: [a] }),
      scenario({ lines: [b, a] }),
      scenario({
        lines: [
          { ...a, quantity: "1000" },
          { ...b, unitPrice: "10" },
        ],
      }),
      scenario({ lines: [b] }),
    ]);
    const checked = checkQuotationConsistency({ quotation: input });
    expect(checked.scenarios.map((offer) => offer.issues)).toMatchObject([
      [
        {
          code: "missing_scenario_item",
          cells: cells("A12"),
          message: expect.stringContaining('"B"'),
        },
      ],
      [],
      [],
      [
        {
          code: "missing_scenario_item",
          cells: cells("A10"),
          message: expect.stringContaining('"A"'),
        },
      ],
    ]);
  });
});
