import type { CellReference } from "./cell-reference";

export interface QuotationIssue {
  code: string;
  field: string | null;
  message: string;
  cells: CellReference[];
}
