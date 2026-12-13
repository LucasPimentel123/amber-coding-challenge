import { and, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import { pageOffset, toPagination } from "../../../../shared/domain/rules/pagination";
import type { PageRequest } from "../../../../shared/domain/types/page";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import { quotes } from "../../../quotations/infrastructure/database/quotations.schema";
import { SUPPLIER_PROFILES } from "../../domain/rules/supplier-profiles";
import type {
  Basket,
  ConfirmedQuotation,
  NegotiationCandidate,
  NegotiationState,
  NegotiationWorkspace,
  Participant,
} from "../../domain/types/negotiation";
import { negotiations } from "./negotiations.schema";
import { readBaskets, readNegotiation, required } from "./read-negotiation";

type BrandRead = { tx: Tx; brandId: string };

const quotationWithNegotiation = {
  id: quotes.id,
  fileName: quotes.fileName,
  supplierName: sql<
    string | null
  >`coalesce(${quotes.reviewedSupplierName}, ${quotes.supplierName})`,
  confirmedAt: quotes.confirmedAt,
  scenarioId: quotes.confirmedScenarioId,
  negotiation: {
    id: negotiations.id,
    status: negotiations.status,
    currentRound: negotiations.currentRound,
    maxRounds: negotiations.maxRounds,
    recommendedOfferId: negotiations.recommendedOfferId,
  },
};

type QuotationRow = Awaited<ReturnType<typeof selectQuotations>>[number];

export async function readCandidates({ tx, brandId, ...page }: BrandRead & PageRequest) {
  const confirmed = and(eq(quotes.brandId, brandId), isNotNull(quotes.confirmedScenarioId));
  const [{ total }] = await tx.select({ total: count() }).from(quotes).where(confirmed);
  const rows = await selectQuotations({ tx, brandId })
    .where(confirmed)
    .orderBy(desc(quotes.confirmedAt), desc(quotes.id))
    .limit(page.pageSize)
    .offset(pageOffset(page));
  const scenarioIds = rows.map((row) => required(row.scenarioId));
  const baskets = await readBaskets({ tx, brandId, scenarioIds });
  const data = rows.map((row, index): NegotiationCandidate => {
    const scenarioId = scenarioIds[index];
    return {
      quotation: confirmedQuotation(row),
      scenarioId,
      baseline: baselineSummary(required(baskets.get(scenarioId))),
      negotiation: row.negotiation,
    };
  });
  return { data, pagination: toPagination({ ...page, total }) };
}

export async function readWorkspace({
  tx,
  brandId,
  quotationId,
}: BrandRead & { quotationId: string }): Promise<NegotiationWorkspace> {
  const [row] = await selectQuotations({ tx, brandId }).where(
    and(eq(quotes.brandId, brandId), eq(quotes.id, quotationId)),
  );
  if (!row) throw new NotFoundException("Quotation not found");
  if (!row.scenarioId) throw new ConflictException("Only a confirmed quotation can be negotiated");

  const quotation = confirmedQuotation(row);
  if (row.negotiation) {
    const state = await readNegotiation({ tx, brandId, id: row.negotiation.id });
    return { quotation, ...startedWorkspace(state) };
  }
  const baskets = await readBaskets({ tx, brandId, scenarioIds: [row.scenarioId] });
  return {
    quotation,
    scenarioId: row.scenarioId,
    baseline: required(baskets.get(row.scenarioId)),
    suppliers: SUPPLIER_PROFILES.map(publicProfile),
    negotiation: null,
  };
}

function selectQuotations({ tx, brandId }: BrandRead) {
  return tx
    .select(quotationWithNegotiation)
    .from(quotes)
    .leftJoin(
      negotiations,
      and(
        eq(negotiations.brandId, brandId),
        eq(negotiations.scenarioId, quotes.confirmedScenarioId),
      ),
    )
    .$dynamic();
}

function confirmedQuotation(row: QuotationRow): ConfirmedQuotation {
  return {
    id: row.id,
    fileName: required(row.fileName),
    supplierName: row.supplierName,
    confirmedAt: required(row.confirmedAt),
  };
}

function baselineSummary({ currency, total, lines }: Basket) {
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);
  return { currency, total, lineCount: lines.length, units };
}

function startedWorkspace({ scenarioId, baseline, suppliers, ...negotiation }: NegotiationState) {
  return { scenarioId, baseline, suppliers: suppliers.map(publicProfile), negotiation };
}

function publicProfile({ supplier, qualityRating }: Pick<Participant, "supplier" | "qualityRating">) {
  return { supplier, qualityRating };
}
