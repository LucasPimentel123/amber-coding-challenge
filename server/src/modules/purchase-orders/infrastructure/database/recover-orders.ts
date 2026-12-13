import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
import { negotiations } from "../../../negotiations/infrastructure/database/negotiations.schema";
import { prepareDraft } from "./order-source";
import { purchaseOrders } from "./purchase-orders.schema";

type BrandTransaction = { tx: Tx; brandId: string };

export async function recoverOrders({
  database,
  brandId,
}: {
  database: BrandScopedDatabase;
  brandId: string;
}) {
  const winners = await database.run({
    brandId,
    work: async (tx) => {
      await restoreLegacyCreationTimes({ tx, brandId });
      return winnersWithoutOrders({ tx, brandId });
    },
  });
  for (const { negotiationId, offerId } of winners) {
    if (!offerId) continue;
    try {
      await database.run({
        brandId,
        work: (tx) => prepareDraft({ tx, brandId, negotiationId, offerId }),
      });
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      console.warn({ event: "draft_skipped", negotiationId, reason: error.message });
    }
  }
}

function restoreLegacyCreationTimes({ tx, brandId }: BrandTransaction) {
  return tx
    .update(purchaseOrders)
    .set({ createdAt: sql`${purchaseOrders.issuedAt}` })
    .where(
      and(
        eq(purchaseOrders.brandId, brandId),
        gt(purchaseOrders.createdAt, purchaseOrders.issuedAt),
      ),
    );
}

function winnersWithoutOrders({ tx, brandId }: BrandTransaction) {
  return tx
    .select({ negotiationId: negotiations.id, offerId: negotiations.recommendedOfferId })
    .from(negotiations)
    .leftJoin(
      purchaseOrders,
      and(eq(purchaseOrders.brandId, brandId), eq(purchaseOrders.negotiationId, negotiations.id)),
    )
    .where(
      and(
        eq(negotiations.brandId, brandId),
        eq(negotiations.status, "completed"),
        isNotNull(negotiations.recommendedOfferId),
        isNull(purchaseOrders.id),
      ),
    );
}
