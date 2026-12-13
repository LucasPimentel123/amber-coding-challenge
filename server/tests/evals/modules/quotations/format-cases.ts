import { readFileSync } from "node:fs";
import { type ExpectedQuotation, line } from "./expected";

export const formatsDir = new URL("./formats/", import.meta.url);

export function readFormat({ name }: { name: string }) {
  return readFileSync(new URL(name, formatsDir));
}

type NumberCell = [value: number, cell: string];

interface Item {
  sku: [value: string, cell: string];
  quantity: NumberCell;
  price: NumberCell | null;
  total?: NumberCell;
  discount?: NumberCell;
}

function item({ sku, quantity, price, total, discount }: Item) {
  return {
    ...line(sku[0], quantity[0], price?.[0] ?? null, discount?.[0] ?? null, total?.[0] ?? null, sku[1]),
    sources: {
      quotedSku: sku[1],
      quantity: quantity[1],
      unitPrice: price?.[1],
      quotedTotal: total?.[1],
      discountPercent: discount?.[1],
    },
  };
}

const small = "TEE-NVY-S";
const medium = "TEE-NVY-M";
const large = "TEE-NVY-L";
const standard = [
  item({ sku: [small, "A5"], quantity: [1000, "B5"], price: [8.5, "C5"] }),
  item({ sku: [medium, "A6"], quantity: [500, "B6"], price: [9, "C6"] }),
  item({ sku: [large, "A7"], quantity: [250, "B7"], price: [10.25, "C7"] }),
];
const [standardSmall, standardMedium, standardLarge] = standard;

const terms = {
  sheet: "Offer",
  currency: "USD",
  paymentTerms: "Net 30",
  leadTime: "45 days",
  quotedTotal: null,
};

type Scenario = Omit<ExpectedQuotation["scenarios"][number], "lines"> & {
  lines: ReturnType<typeof item>[];
};

export interface FormatCase {
  name: string;
  expected: Omit<ExpectedQuotation, "scenarios"> & { scenarios: Scenario[] };
  warnings?: { code: string; cells: string[] }[];
}

function quote(...scenarios: Scenario[]) {
  return { supplierName: "North Textiles", quotedOn: null, scenarios };
}

function single(lines: Scenario["lines"]) {
  return quote({ ...terms, lines });
}

const holdoutTerms = {
  sheet: "Tarifs été",
  currency: "EUR",
  paymentTerms: "40/60",
  leadTime: "4-6 weeks after deposit",
  quotedTotal: null,
};

export const formatCases: FormatCase[] = [
  {
    name: "01-multi-level-headers.xlsx",
    expected: quote(
      {
        ...terms,
        lines: [
          item({ sku: [small, "A6"], quantity: [1000, "B4"], price: [8.5, "B6"], total: [8500, "C6"] }),
          item({ sku: [medium, "A7"], quantity: [1000, "B4"], price: [9, "B7"], total: [9000, "C7"] }),
        ],
      },
      {
        ...terms,
        lines: [
          item({ sku: [small, "A6"], quantity: [5000, "D4"], price: [7.5, "D6"], total: [37500, "E6"] }),
          item({ sku: [medium, "A7"], quantity: [5000, "D4"], price: [8, "D7"], total: [40000, "E7"] }),
        ],
      },
    ),
  },
  {
    name: "02-side-by-side.xlsx",
    expected: quote(
      {
        ...terms,
        paymentTerms: "30/70",
        leadTime: "60 days",
        lines: [
          item({ sku: [small, "A8"], quantity: [500, "B8"], price: [8.5, "C8"] }),
          item({ sku: [medium, "A9"], quantity: [500, "B9"], price: [9, "C9"] }),
        ],
      },
      {
        ...terms,
        paymentTerms: "50/50",
        leadTime: "25 days",
        lines: [
          item({ sku: [medium, "E8"], quantity: [500, "F8"], price: [11, "G8"] }),
          item({ sku: [small, "E9"], quantity: [500, "F9"], price: [10.5, "G9"] }),
        ],
      },
    ),
  },
  {
    name: "03-product-cards.xlsx",
    warnings: [],
    expected: single([
      item({ sku: [small, "B5"], quantity: [1000, "B7"], price: [8.5, "B8"], total: [8500, "B9"] }),
      item({ sku: [medium, "B12"], quantity: [500, "B14"], price: [9, "B15"], total: [4500, "B16"] }),
    ]),
  },
  {
    name: "04-multiple-rows.xlsx",
    expected: single([
      item({ sku: [small, "A5"], quantity: [1000, "C6"], price: [8.5, "D7"] }),
      item({ sku: [medium, "A8"], quantity: [500, "C9"], price: [9, "D10"] }),
    ]),
  },
  {
    name: "05-repeated-headers.xlsx",
    warnings: [],
    expected: quote({
      ...terms,
      quotedTotal: 3600,
      lines: [
        item({ sku: [small, "A5"], quantity: [100, "B5"], price: [8, "C5"], total: [800, "D5"] }),
        item({ sku: [medium, "A6"], quantity: [200, "B6"], price: [9, "C6"], total: [1800, "D6"] }),
        item({ sku: [large, "A11"], quantity: [100, "B11"], price: [10, "C11"], total: [1000, "D11"] }),
      ],
    }),
  },
  {
    name: "06-separate-terms.xlsx",
    expected: {
      supplierName: "North Textiles",
      quotedOn: "2026-04-15",
      scenarios: [{
        ...terms,
        sheet: "Products",
        lines: [
          item({ sku: [small, "A2"], quantity: [1000, "B2"], price: [8.5, "C2"] }),
          item({ sku: [medium, "A3"], quantity: [500, "B3"], price: [9, "C3"] }),
          item({ sku: [large, "A4"], quantity: [250, "B4"], price: [10.25, "C4"] }),
        ],
      }],
    },
  },
  {
    name: "07-localized-numbers.xlsx",
    warnings: [],
    expected: single([
      standardSmall,
      item({ sku: [medium, "A6"], quantity: [1000, "B6"], price: [9.5, "C6"] }),
      item({ sku: [large, "A7"], quantity: [1000, "B7"], price: [10.5, "C7"] }),
      item({ sku: ["TEE-NVY-XL", "A8"], quantity: [1000, "B8"], price: [11.5, "C8"] }),
    ]),
  },
  {
    name: "08-competing-prices.xlsx",
    expected: single([
      item({ sku: [small, "A5"], quantity: [500, "C5"], price: [8.5, "E5"], total: [4250, "F5"] }),
      item({ sku: [medium, "A6"], quantity: [500, "C6"], price: [9, "E6"], total: [4500, "F6"] }),
    ]),
  },
  {
    name: "09-vertical-merges.xlsx",
    expected: single([
      item({ sku: [small, "A5"], quantity: [500, "B5"], price: [8.5, "C5"] }),
      item({ sku: [medium, "A6"], quantity: [500, "B5"], price: [9, "C6"] }),
      standardLarge,
    ]),
  },
  {
    name: "10-offset-table.xlsx",
    expected: single([
      item({ sku: [small, "F19"], quantity: [1000, "G19"], price: [8.5, "H19"] }),
      item({ sku: [medium, "F20"], quantity: [500, "G20"], price: [9, "H20"] }),
      item({ sku: [large, "F21"], quantity: [250, "G21"], price: [10.25, "H21"] }),
    ]),
  },
  {
    name: "11-shuffled-columns.xlsx",
    expected: single([
      item({ sku: [small, "D5"], quantity: [1000, "E5"], price: [8.5, "C5"], total: [8500, "A5"] }),
      item({ sku: [medium, "D6"], quantity: [500, "E6"], price: [9, "C6"], total: [4500, "A6"] }),
      item({ sku: [large, "D7"], quantity: [250, "E7"], price: [10.25, "C7"], total: [2562.5, "A7"] }),
    ]),
  },
  { name: "12-dirty-headers.xlsx", expected: single(standard) },
  {
    name: "13-mixed-languages.xlsx",
    expected: quote({ ...terms, leadTime: "45 dias", lines: standard }),
  },
  {
    name: "14-numeric-skus.xlsx",
    expected: single([
      item({ sku: ["00123", "A5"], quantity: [1000, "B5"], price: [8.5, "C5"] }),
      item({ sku: ["00042", "A6"], quantity: [500, "B6"], price: [9, "C6"] }),
      item({ sku: ["00720", "A7"], quantity: [250, "B7"], price: [10.25, "C7"] }),
    ]),
  },
  {
    name: "15-formula-variants.xlsx",
    expected: single([
      standardSmall,
      item({ sku: [medium, "A6"], quantity: [500, "B6"], price: null }),
      item({ sku: [large, "A7"], quantity: [250, "B7"], price: null }),
    ]),
    warnings: [
      { code: "missing_unit_price", cells: ["Offer!A6"] },
      { code: "missing_unit_price", cells: ["Offer!A7"] },
    ],
  },
  {
    name: "16-hidden-history.xlsx",
    expected: single(standard),
    warnings: [
      { code: "hidden_content_skipped", cells: [] },
      { code: "hidden_content_skipped", cells: ["Offer!E4", "Offer!E5", "Offer!E6", "Offer!E7"] },
    ],
  },
  {
    name: "17-duplicate-skus.xlsx",
    expected: single([
      standardSmall,
      standardMedium,
      item({ sku: [small, "A7"], quantity: [250, "B7"], price: [10.25, "C7"] }),
    ]),
    warnings: [
      { code: "duplicate_sku", cells: ["Offer!A5"] },
      { code: "duplicate_sku", cells: ["Offer!A7"] },
    ],
  },
  {
    name: "18-missing-boundary-prices.xlsx",
    expected: single([
      item({ sku: [small, "A5"], quantity: [1000, "B5"], price: null }),
      standardMedium,
      item({ sku: [large, "A7"], quantity: [250, "B7"], price: null }),
    ]),
    warnings: [
      { code: "missing_unit_price", cells: ["Offer!A5"] },
      { code: "missing_unit_price", cells: ["Offer!A7"] },
    ],
  },
  {
    name: "19-discount-formats.xlsx",
    expected: single([
      item({ sku: [small, "A5"], quantity: [1000, "B5"], price: [8.5, "C5"], discount: [5, "D5"] }),
      item({ sku: [medium, "A6"], quantity: [500, "B6"], price: [9, "C6"], discount: [5, "D6"] }),
      item({ sku: [large, "A7"], quantity: [250, "B7"], price: [10.25, "C7"], discount: [5, "D7"] }),
    ]),
  },
  {
    name: "20-non-quotation.xlsx",
    expected: { supplierName: null, quotedOn: null, scenarios: [] },
    warnings: [{ code: "missing_supplier", cells: [] }],
  },
  {
    name: "21-combined-holdout.xlsx",
    expected: {
      supplierName: "Elm Ridge Mills",
      quotedOn: null,
      scenarios: [
        {
          ...holdoutTerms,
          lines: [
            item({ sku: ["OB007-BAS-L", "B6"], quantity: [600, "C4"], price: [12.25, "C6"], total: [7350, "D6"] }),
            item({ sku: ["MC026-FNV-S", "B7"], quantity: [600, "C4"], price: [3.75, "C7"], total: [2250, "D7"] }),
            item({ sku: ["MC026-FNV-M", "B8"], quantity: [600, "C4"], price: [3.75, "C8"], total: [2250, "D8"] }),
          ],
        },
        {
          ...holdoutTerms,
          lines: [
            item({ sku: ["OB007-BAS-L", "B6"], quantity: [2400, "E4"], price: [11.5, "E6"], total: [27600, "F6"] }),
            item({ sku: ["MC026-FNV-S", "B7"], quantity: [2400, "E4"], price: [3.5, "E7"], total: [8400, "F7"] }),
            item({ sku: ["MC026-FNV-M", "B8"], quantity: [2400, "E4"], price: [3.5, "E8"], total: [8400, "F8"] }),
          ],
        },
      ],
    },
  },
];
