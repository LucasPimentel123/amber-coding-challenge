import type { CellReference } from "../types/cell-reference";
import type { QuotationIssue } from "../types/quotation-issue";
import type {
  VerifiedLine,
  VerifiedQuotation,
  VerifiedScenario,
} from "../types/verified-quotation";
import { checkAmounts } from "./check-amounts";

const requiredFields = {
  supplierName: { code: "missing_supplier", label: "Supplier" },
  paymentTerms: { code: "missing_payment_terms", label: "Payment terms" },
  leadTime: { code: "missing_lead_time", label: "Lead time" },
  currency: { code: "missing_currency", label: "Currency" },
  quantity: { code: "missing_quantity", label: "Quantity" },
  unitPrice: { code: "missing_unit_price", label: "Unit price" },
};

export function checkQuotationConsistency({
  quotation,
}: {
  quotation: VerifiedQuotation;
}): VerifiedQuotation {
  const items = indexItems({ scenarios: quotation.scenarios });
  return {
    ...quotation,
    issues: [
      ...quotation.issues,
      ...missingValues({ record: quotation, fields: ["supplierName"] }),
    ],
    scenarios: quotation.scenarios.map((scenario) => checkScenario({ scenario, items })),
  };
}

function missingValues<Field extends keyof typeof requiredFields>({
  record,
  fields,
  cells = [],
}: {
  record: Record<Field, string | null> & { issues: QuotationIssue[] };
  fields: Field[];
  cells?: CellReference[];
}): QuotationIssue[] {
  const issues: QuotationIssue[] = [];
  for (const field of fields) {
    if (record[field] !== null || record.issues.some((issue) => issue.field === field)) continue;
    const { code, label } = requiredFields[field];
    issues.push({ code, field, message: `${label} missing.`, cells });
  }
  return issues;
}

interface ItemSource {
  scenarioNumber: number;
  cells: CellReference[];
}

function indexItems({ scenarios }: { scenarios: VerifiedScenario[] }): Map<string, ItemSource> {
  const items = new Map<string, ItemSource>();
  for (const [index, scenario] of scenarios.entries()) {
    for (const { quotedSku, sourceCells } of scenario.lines) {
      if (quotedSku === null || items.has(quotedSku)) continue;
      items.set(quotedSku, { scenarioNumber: index + 1, cells: sourceCells.quotedSku ?? [] });
    }
  }
  return items;
}

function checkScenario({
  scenario,
  items,
}: {
  scenario: VerifiedScenario;
  items: Map<string, ItemSource>;
}): VerifiedScenario {
  const bySku = Map.groupBy(scenario.lines, (line) => line.quotedSku);
  const amounts = checkAmounts({ scenario });
  return {
    ...scenario,
    issues: [
      ...scenario.issues,
      ...missingValues({
        record: scenario,
        fields: ["paymentTerms", "leadTime", "currency"],
        cells: scenario.sourceCells.label,
      }),
      ...amounts.issues,
      ...missingItems({ items, bySku }),
    ],
    lines: amounts.lines.map((line) => checkLine({ line, bySku })),
  };
}

type LinesBySku = Map<string | null, VerifiedLine[]>;

function checkLine({ line, bySku }: { line: VerifiedLine; bySku: LinesBySku }): VerifiedLine {
  return {
    ...line,
    issues: [
      ...line.issues,
      ...missingValues({
        record: line,
        fields: ["quantity", "unitPrice"],
        cells: line.sourceCells.quotedSku ?? line.sourceCells.description,
      }),
      ...duplicateSku({ line, bySku }),
    ],
  };
}

function missingItems({
  items,
  bySku,
}: {
  items: Map<string, ItemSource>;
  bySku: LinesBySku;
}): QuotationIssue[] {
  const issues: QuotationIssue[] = [];
  for (const [sku, source] of items) {
    if (bySku.has(sku)) continue;
    issues.push({
      code: "missing_scenario_item",
      field: "quotedSku",
      message: `SKU "${sku}" from scenario ${source.scenarioNumber} is missing in this scenario.`,
      cells: source.cells,
    });
  }
  return issues;
}

function duplicateSku({
  line,
  bySku,
}: {
  line: VerifiedLine;
  bySku: LinesBySku;
}): QuotationIssue[] {
  const { quotedSku, sourceCells } = line;
  if (quotedSku === null || (bySku.get(quotedSku)?.length ?? 0) < 2) return [];
  return [
    {
      code: "duplicate_sku",
      field: "quotedSku",
      message: `SKU "${quotedSku}" appears more than once in this scenario.`,
      cells: sourceCells.quotedSku ?? [],
    },
  ];
}
