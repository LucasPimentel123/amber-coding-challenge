import { describe, expect, it } from "vitest";
import { matchesCellValue } from "../../../../../../src/modules/quotations/domain/rules/match-cell-value";
import type { QuotationField } from "../../../../../../src/modules/quotations/domain/types/verified-quotation";
import type { Cell } from "../../../../../../src/modules/quotations/domain/types/workbook";

const position = { address: "A1", row: 1, column: 1, numberFormat: null, formula: null };

function text(value: string): Cell {
  return { ...position, kind: "string", value, text: value };
}

function numeric(value: number, display = String(value), numberFormat: string | null = null): Cell {
  return { ...position, kind: "number", value, text: display, numberFormat };
}

const total = {
  ...numeric(23987.999999999996, "$23,988.00", '"$"#,##0.00'),
  formula: "C18*D18",
};
const date: Cell = { ...position, kind: "date", value: "2026-01-01", text: "1/1/26" };

const examples: [QuotationField, Cell, string, string][] = [
  ["quotedSku", text("0PP027-FNV-28"), "0PP027-FNV-28", "OPP027-FNV-28"],
  ["quotedSku", numeric(123, "00123", "00000"), "00123", "123"],
  ["description", text("Vector Hybrid"), "Vector Hybrid", "vector hybrid"],
  ["supplierName", text("Factory Name: Acme Ltd."), "Acme Ltd.", "Acme Inc."],
  ["supplierName", text("AcmeCorp / Acme"), "Acme", "AcmeCo"],
  ["label", text("Offer A"), "Offer A", "Offer B"],
  ["quotedOn", date, "2026-01-01", "2026-01-02"],
  ["quotedOn", text("报价日期: 2026-02-05"), "2026-02-05", "2026-05-02"],
  ["currency", text("币种：美元（USD"), "USD", "CNY"],
  ["currency", text("Price in EUR"), "EUR", "PRI"],
  ["currency", text("Unit FOB Price (BRL)"), "BRL", "FOB"],
  ["currency", text("All prices in USD"), "USD", "ALL"],
  ["currency", text("Currency: usd"), "USD", "EUR"],
  ["currency", numeric(15, "15.00", "[$USD-409]0.00"), "USD", "EUR"],
  ["paymentTerms", text("30/70"), "30/70", "30"],
  ["leadTime", text("4-6 weeks after deposit"), "4-6 weeks after deposit", "6 weeks after deposit"],
  ["leadTime", text("Lead time: 4-6 weeks after deposit"), "4-6 weeks after deposit", "4-6 weeks"],
  ["leadTime", text("60 days"), "60 days", "60"],
  ["leadTime", text("Up to 60 days"), "Up to 60 days", "60 days"],
  ["paymentTerms", text("Payment due within 30 days"), "Payment due within 30 days", "30 days"],
  ["paymentTerms", text("Payment terms: 30/70"), "30/70", "70"],
  ["quantity", text("Unit FOB Price - Qty 1000"), "1000", "100"],
  ["quantity", text("Qty 1,000.25 pcs"), "1000.25", "1000"],
  ["unitPrice", text("8,50"), "8.5", "850"],
  ["unitPrice", text("1.250,50 EUR"), "1250.5", "1.25"],
  ["unitPrice", text("1 250,50"), "1250.5", "250.5"],
  ["quotedTotal", text("−€ 1.234.567,89"), "-1234567.89", "1234567.89"],
  ["discountPercent", text("2,5%"), "2.5", "25"],
  ["quantity", text("0,125"), "0.125", "125"],
  ["quantity", numeric(1, "1.000", "0.000"), "1", "1000"],
  ["quantity", numeric(1000, "1.000", "#,##0"), "1000", "1"],
  ["quantity", text("Qty 1\u00a0000"), "1000", "0"],
  ["quantity", text("Qty 1\u202f250\u202f000"), "1250000", "250"],
  ["unitPrice", text("1 250.00 USD"), "1250", "1"],
  ["unitPrice", text("1 250.00 USD"), "1250.00", "250"],
  ["quantity", text("1e3 or 25"), "25", "1"],
  ["quantity", text("1e-3 or 25"), "25", "-3"],
  ["quantity", text("10-20 or 25"), "25", "-20"],
  ["quantity", text("2026-02-05 or 25"), "25", "-5"],
  ["quantity", text("1  250 or 25"), "1250", "250"],
  ["quantity", numeric(1.25), "1.250", "1"],
  ["quantity", numeric(1e-7), "0.0000001", "0"],
  ["unitPrice", numeric(10.49, "$10.49"), "10.490", "10.490000000000001"],
  ["unitPrice", text("-12.50"), "-12.5", "12.5"],
  ["quotedTotal", text("Total: -$1,230.50"), "-1230.5", "1230.5"],
  ["discountPercent", numeric(0.05, "5%", "0%"), "5", "0.05"],
  ["discountPercent", numeric(5), "5.00", "500"],
  ["discountPercent", text("Discount 5%"), "5", "0.05"],
  ["quotedTotal", total, "23988", "23988.01"],
  ["quotedTotal", total, "23987.999999999996", "18"],
];

describe("matchesCellValue", () => {
  it.each([
    ["1.000", "1"],
    ["1.000", "1000"],
    ["1,000", "1"],
    ["1,000", "1000"],
    ["1.234,56.7", "1234.567"],
    ["1.234 567,89", "1234567.89"],
    ["12,34,56", "123456"],
  ])("rejects ambiguous or invalid %s as evidence for %s", (source, value) => {
    expect(matchesCellValue({ field: "unitPrice", value, sources: [text(source)] })).toBe(false);
  });

  it.each(examples)("verifies %s against %o", (field, source, valid, invalid) => {
    expect(matchesCellValue({ field, value: valid, sources: [source] })).toBe(true);
    expect(matchesCellValue({ field, value: invalid, sources: [source] })).toBe(false);
  });

  it.each([
    ["Unit FOB Price - Qty 1000", "FOB"],
    ["Currency: USD or EUR", "USD"],
    ["Currency: USD or EUR", "EUR"],
    ["Price: US$ 5 or € 6", "USD"],
  ])("rejects ambiguous or invalid currency evidence in %s", (source, value) => {
    expect(matchesCellValue({ field: "currency", value, sources: [text(source)] })).toBe(false);
  });

  it("does not use ambiguous currency symbols or a rounded display as evidence", () => {
    expect(matchesCellValue({ field: "currency", value: "USD", sources: [numeric(5, "$5")] })).toBe(
      false,
    );
    const rounded = { ...numeric(9.995, "10.00"), formula: "A2*B2" };
    expect(matchesCellValue({ field: "unitPrice", value: "10", sources: [rounded] })).toBe(false);
  });

  it.each([
    [167594.59999999995, "$167,594.60", "167594.6"],
    [Array.from({ length: 100 }, () => 0.1).reduce((sum, price) => sum + price, 0), "10.00", "10"],
  ] as const)("accepts accumulated SUM error in a cached total of %s", (cached, display, value) => {
    const source = { ...numeric(cached, display), formula: "SUM(B1:B100)" };
    expect(matchesCellValue({ field: "quotedTotal", value, sources: [source] })).toBe(true);
  });

  it("allows formula error after converting a discount to percentage points", () => {
    const source = { ...numeric(1 - 93 / 100, "7%", "0%"), formula: "1-B2/B3" };
    expect(matchesCellValue({ field: "discountPercent", value: "7", sources: [source] })).toBe(
      true,
    );
  });

  it("requires both a formula and a matching display to tolerate floating-point error", () => {
    const cached = 9.99999999999998;
    const literal = numeric(cached, "10.00");
    const exactDisplay = { ...numeric(cached), formula: "SUM(B1:B100)" };
    for (const source of [literal, exactDisplay]) {
      expect(matchesCellValue({ field: "quotedTotal", value: "10", sources: [source] })).toBe(
        false,
      );
    }
  });

  it("rejects a cent lost to display rounding even on a large total", () => {
    const source = { ...numeric(100000000000.01, "100,000,000,000"), formula: "SUM(B1:B100)" };
    expect(
      matchesCellValue({ field: "quotedTotal", value: "100000000000", sources: [source] }),
    ).toBe(false);
  });

  it("requires both parts of a lead time, in either citation order", () => {
    const header = text("Lead Time (Days)");
    const amount = numeric(60);
    const matches = (value: string, sources: Cell[]) =>
      matchesCellValue({ field: "leadTime", value, sources });
    expect(matches("60 days", [amount, header])).toBe(true);
    expect(matches("60 days", [header, amount])).toBe(true);
    expect(matches("60 business days", [text("Lead Time (Business Days)"), amount])).toBe(true);
    expect(matches("60天", [text("交期（天）"), amount])).toBe(true);
    expect(matches("60 days", [amount])).toBe(false);
    expect(matches("60 weeks", [amount, header])).toBe(false);
    expect(matches("6 days", [amount, header])).toBe(false);
    expect(matches("60 days after deposit", [amount, header])).toBe(false);
  });

  it("requires every fragment of text split across cells", () => {
    const sources = [text("Acme"), text("Manufacturing")];
    expect(matchesCellValue({ field: "supplierName", value: "Acme Manufacturing", sources })).toBe(
      true,
    );
    expect(matchesCellValue({ field: "supplierName", value: "Acme Holdings", sources })).toBe(
      false,
    );
  });
});
