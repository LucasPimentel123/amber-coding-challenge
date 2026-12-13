import type { PageRequest, Pagination } from "../../../../shared/domain/types/page";
import type { Supplier } from "../rules/supplier-profiles";
import type { Outcome } from "../rules/recommendation";
import type {
  BrandRequest,
  CapacityChange,
  NegotiationCandidate,
  NegotiationState,
  NegotiationStatus,
  NegotiationWorkspace,
  PrivateTerms,
  SupplierReply,
} from "../types/negotiation";

export interface StartNegotiation {
  brandId: string;
  scenarioId: string;
  buyerInstructions?: string;
}

export interface NegotiationKey {
  brandId: string;
  id: string;
}

export type SupplierKey = NegotiationKey & { supplier: Supplier };
export type RecordReply = SupplierKey &
  SupplierReply & { round: number; capacityChange?: CapacityChange };

export interface NegotiationRepository {
  start(input: StartNegotiation): Promise<{ id: string; status: NegotiationStatus }>;
  load(key: NegotiationKey): Promise<NegotiationState>;
  listCandidates(
    input: PageRequest & { brandId: string },
  ): Promise<{ data: NegotiationCandidate[]; pagination: Pagination }>;
  findWorkspace(input: { brandId: string; quotationId: string }): Promise<NegotiationWorkspace>;
  privateTerms(key: SupplierKey): Promise<PrivateTerms>;
  listPending(input: { brandId: string }): Promise<NegotiationKey[]>;
  retry(key: NegotiationKey): Promise<void>;
  begin(key: NegotiationKey): Promise<boolean>;
  recordRequest(input: NegotiationKey & BrandRequest & { round: number }): Promise<void>;
  recordReply(input: RecordReply): Promise<void>;
  recordFinish(input: NegotiationKey & { justification: string }): Promise<void>;
  complete(input: NegotiationKey & Outcome): Promise<void>;
  fail(input: NegotiationKey & { reason: string }): Promise<void>;
}
