import {
  type Quote,
  type QuoteDetail,
  type QuoteLine,
  type QuoteScenario,
  type QuotesPage,
  type ScenarioReview,
  QUOTES_PAGE_SIZE,
} from "@/features/quotes/quotes.queries";

export function aQuote(overrides: Partial<Quote> = {}): Quote {
  return {
    id: "0b6f1c1e-4d1a-4f4e-9a57-3f0f8f1c2a01",
    fileName: "quotation_1.xlsx",
    supplierName: "Dongguan Everbright Textiles",
    quotedOn: "2026-01-01",
    status: "extracted",
    extractionError: null,
    confirmedAt: null,
    createdAt: "2026-12-10T14:30:00.000Z",
    ...overrides,
  };
}

interface QuotesPageInput {
  quotes: Quote[];
  pagination?: Partial<QuotesPage["pagination"]>;
}

export function aQuotesPage({ quotes, pagination = {} }: QuotesPageInput): QuotesPage {
  const total = pagination.total ?? quotes.length;
  const pageSize = pagination.pageSize ?? QUOTES_PAGE_SIZE;
  return {
    data: quotes,
    pagination: {
      page: 1,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
      ...pagination,
    },
  };
}

export function anXlsxFile(name = "quotation_2.xlsx") {
  return new File(["workbook"], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function aQuoteLine(overrides: Partial<QuoteLine> = {}): QuoteLine {
  return {
    id: "6a1d1c3e-0000-4000-8000-000000000001",
    position: 1,
    quotedSku: "OPP027-FNV-28-30",
    description: "Wide-leg trouser",
    quantity: "1000",
    unitPrice: "49",
    discountPercent: null,
    quotedTotal: "49000",
    reviewedQuantity: null,
    reviewedUnitPrice: null,
    reviewedDiscountPercent: null,
    sourceCells: { quotedSku: [{ sheet: "Sheet1", cell: "A2" }] },
    issues: [],
    suggestedVariants: [],
    matchedVariant: {
      id: "7b2e2d4f-0000-4000-8000-000000000001",
      sku: "OPP027-FNV-28-30",
      parentCode: "OPP027",
      name: "Wide-leg trouser",
      color: "Navy",
      size: "28/30",
    },
    ...overrides,
  };
}

export function aScenarioReview(overrides: Partial<ScenarioReview> = {}): ScenarioReview {
  return {
    blockers: [],
    warnings: [],
    total: "49000.00",
    lineTotals: { [aQuoteLine().id]: "49000.00" },
    ...overrides,
  };
}

export function aQuoteScenario(overrides: Partial<QuoteScenario> = {}): QuoteScenario {
  return {
    id: "5c0f0b2d-0000-4000-8000-000000000001",
    position: 1,
    label: "Qty 1000",
    currency: "USD",
    paymentTerms: "30/70",
    leadTime: "90 days",
    quotedTotal: "49000",
    reviewedCurrency: null,
    reviewedPaymentTerms: null,
    reviewedLeadTime: null,
    sourceCells: {},
    issues: [],
    lines: [aQuoteLine()],
    review: aScenarioReview(),
    ...overrides,
  };
}

export function aQuoteDetail(overrides: Partial<QuoteDetail> = {}): QuoteDetail {
  return {
    ...aQuote(),
    reviewedSupplierName: null,
    confirmedScenarioId: null,
    sourceCells: {},
    issues: [],
    scenarios: [aQuoteScenario()],
    ...overrides,
  };
}
