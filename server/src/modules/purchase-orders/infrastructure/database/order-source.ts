import { and, eq } from "drizzle-orm";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import { products, productVariants } from "../../../catalog/infrastructure/database/catalog.schema";
import {
  negotiations,
  offers,
} from "../../../negotiations/infrastructure/database/negotiations.schema";
import {
  byNegotiation,
  readNegotiation,
} from "../../../negotiations/infrastructure/database/read-negotiation";
import {
  quoteLines,
  quotes,
  quoteScenarios,
} from "../../../quotations/infrastructure/database/quotations.schema";
import { purchaseOrderSnapshot } from "../../domain/rules/purchase-order-snapshot";
import type { PurchaseOrderSnapshot } from "../../domain/types/purchase-order";
import { purchaseOrderLines, purchaseOrders } from "./purchase-orders.schema";

interface OrderInput {
  tx: Tx;
  brandId: string;
  negotiationId: string;
  offerId: string;
}

export async function prepareDraft(input: OrderInput) {
  const source = await loadSource(input);
  const snapshot = purchaseOrderSnapshot({ ...source, offerId: input.offerId });
  await saveDraft({ ...input, snapshot });
}

export async function loadSource(input: OrderInput) {
  const { tx, brandId, negotiationId } = input;
  const rows = await lockQuotation(input);
  if (!rows.length) throw new ConflictException("The winning quotation is unavailable.");
  const negotiation = await readNegotiation({ tx, brandId, id: negotiationId });
  return {
    negotiation,
    supplierName: rows[0].supplierName,
    lines: rows.map(({ line, productName }) => ({
      position: line.position,
      description: line.description ?? productName,
      sku: line.quotedSku,
      unitPrice: line.reviewedUnitPrice ?? line.unitPrice,
      discountPercent: line.reviewedDiscountPercent ?? line.discountPercent,
    })),
  };
}

function lockQuotation({ tx, brandId, offerId, negotiationId }: OrderInput) {
  return tx
    .select({ supplierName: quotes.supplierName, line: quoteLines, productName: products.name })
    .from(offers)
    .innerJoin(negotiations, byNegotiation({ brandId, id: negotiationId }))
    .innerJoin(
      quotes,
      and(
        eq(quotes.brandId, brandId),
        eq(quotes.id, offers.quoteId),
        eq(quotes.status, "negotiated"),
      ),
    )
    .innerJoin(
      quoteScenarios,
      and(eq(quoteScenarios.brandId, brandId), eq(quoteScenarios.quoteId, quotes.id)),
    )
    .innerJoin(
      quoteLines,
      and(eq(quoteLines.brandId, brandId), eq(quoteLines.scenarioId, quoteScenarios.id)),
    )
    .innerJoin(
      productVariants,
      and(
        eq(productVariants.brandId, brandId),
        eq(productVariants.id, quoteLines.productVariantId),
      ),
    )
    .innerJoin(
      products,
      and(eq(products.brandId, brandId), eq(products.id, productVariants.productId)),
    )
    .where(and(eq(offers.brandId, brandId), eq(offers.id, offerId)))
    .orderBy(quoteLines.position)
    .for("share");
}

async function saveDraft({
  tx,
  brandId,
  negotiationId,
  offerId,
  snapshot,
}: OrderInput & {
  snapshot: PurchaseOrderSnapshot;
}) {
  const { lines, ...terms } = snapshot;
  const [order] = await tx
    .insert(purchaseOrders)
    .values({ brandId, negotiationId, offerId, ...terms })
    .onConflictDoNothing({ target: [purchaseOrders.brandId, purchaseOrders.negotiationId] })
    .returning({ id: purchaseOrders.id });
  if (!order) return;
  await tx.insert(purchaseOrderLines).values(
    lines.map((line) => ({
      ...line,
      quantity: String(line.quantity),
      brandId,
      purchaseOrderId: order.id,
    })),
  );
}
