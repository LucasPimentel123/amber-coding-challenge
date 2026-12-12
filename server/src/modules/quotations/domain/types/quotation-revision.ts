export interface LineChanges {
  productVariantId?: string | null;
  quantity?: string | null;
  unitPrice?: string | null;
  discountPercent?: string | null;
}

export interface ScenarioChanges {
  currency?: string | null;
  paymentTerms?: string | null;
  leadTime?: string | null;
}

export type QuotationRevision =
  | { target: "quotation"; supplierName: string | null }
  | { target: "scenario"; scenarioId: string; changes: ScenarioChanges }
  | { target: "line"; lineId: string; changes: LineChanges };
