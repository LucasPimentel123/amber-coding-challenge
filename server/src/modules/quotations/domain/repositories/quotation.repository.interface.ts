import type { PageRequest, Pagination } from "../../../../shared/domain/types/page";
import type { ProductVariant } from "../../../catalog/domain/types/product";
import type { QuotationStatus } from "../types/quotation-status";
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
  status: QuotationStatus;
  extractionError: string | null;
  createdAt: Date;
}

export interface QuotationRepository {
  create(input: Upload): Promise<{ created: boolean; quotation: QuotationSummary }>;
  retry(key: QuotationKey): Promise<QuotationSummary>;
  loadPending(key: QuotationKey): Promise<Uint8Array | undefined>;
  complete(input: QuotationKey & { result: VerifiedQuotation }): Promise<void>;
  fail(input: QuotationKey & { reason: string }): Promise<void>;
}

type Positioned = { id: string; position: number };
type StoredScenario = Positioned &
  Omit<VerifiedScenario, "lines"> & {
    lines: (Positioned & VerifiedLine & { matchedVariant: ProductVariant | null })[];
  };

export interface QuotationQueries {
  list(input: PageRequest & { brandId: string }): Promise<{
    data: QuotationSummary[];
    pagination: Pagination;
  }>;
  findById(key: QuotationKey): Promise<
    QuotationSummary &
      Omit<VerifiedQuotation, "scenarios"> & {
        scenarios: StoredScenario[];
      }
  >;
}
