import { type Quote, type QuotesPage, QUOTES_PAGE_SIZE } from "@/features/quotes/quotes.queries";

export function aQuote(overrides: Partial<Quote> = {}): Quote {
  return {
    id: "0b6f1c1e-4d1a-4f4e-9a57-3f0f8f1c2a01",
    fileName: "quotation_1.xlsx",
    supplierName: "Dongguan Everbright Textiles",
    quotedOn: "2026-01-01",
    status: "extracted",
    extractionError: null,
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
