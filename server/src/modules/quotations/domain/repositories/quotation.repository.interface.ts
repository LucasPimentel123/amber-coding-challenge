import type { PageRequest, Pagination } from "../../../../shared/domain/types/page";
import type { ProductVariant } from "../../../catalog/domain/types/product";
import type { QuotationRevision } from "../types/quotation-revision";
import type { UploadStatus } from "../types/quotation-status";
import type {
  VerifiedQuotation,
  VerifiedScenario,
  VerifiedLine,
} from "../types/verified-quotation";

export interface QuotationKey {
  brandId: string;
  id: string;
}

export interface Upload {
  brandId: string;
  fileName: string;
  content: Uint8Array;
}

export interface QuotationSummary {
  id: string;
  fileName: string;
  supplierName: string | null;
  quotedOn: string | null;
  status: UploadStatus;
  extractionError: string | null;
  confirmedAt: Date | null;
  createdAt: Date;
}

export interface QuotationRepository {
  create(input: Upload): Promise<{ created: boolean; quotation: QuotationSummary }>;
  retry(key: QuotationKey): Promise<QuotationSummary>;
  loadPending(key: QuotationKey): Promise<Uint8Array | undefined>;
  complete(input: QuotationKey & { result: VerifiedQuotation }): Promise<void>;
  fail(input: QuotationKey & { reason: string }): Promise<void>;
  revise(input: QuotationKey & { revision: QuotationRevision }): Promise<void>;
  confirm(
    input: QuotationKey & {
      scenarioId: string;
      ensureConfirmable: (quotation: StoredQuotation) => void;
    },
  ): Promise<void>;
}

type Positioned = { id: string; position: number };

export type StoredLine = Positioned &
  VerifiedLine & {
    reviewedQuantity: string | null;
    reviewedUnitPrice: string | null;
    reviewedDiscountPercent: string | null;
    matchedVariant: ProductVariant | null;
    suggestedVariants: ProductVariant[];
  };

export type StoredScenario = Positioned &
  Omit<VerifiedScenario, "lines"> & {
    reviewedCurrency: string | null;
    reviewedPaymentTerms: string | null;
    reviewedLeadTime: string | null;
    lines: StoredLine[];
  };

export type StoredQuotation = QuotationSummary &
  Omit<VerifiedQuotation, "scenarios"> & {
    reviewedSupplierName: string | null;
    confirmedScenarioId: string | null;
    scenarios: StoredScenario[];
  };

export interface QuotationQueries {
  list(input: PageRequest & { brandId: string }): Promise<{
    data: QuotationSummary[];
    pagination: Pagination;
  }>;
  findById(key: QuotationKey): Promise<StoredQuotation>;
}
