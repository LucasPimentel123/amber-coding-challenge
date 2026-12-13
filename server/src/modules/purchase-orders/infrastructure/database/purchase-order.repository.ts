import { and, eq } from "drizzle-orm";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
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
import type {
  PurchaseOrderRepository,
  IssuanceTransaction,
} from "../../domain/repositories/purchase-order.repository.interface";
import type { IssuePurchaseOrder, PurchaseOrderSnapshot } from "../../domain/types/purchase-order";
import { purchaseOrderLines, purchaseOrders } from "./purchase-orders.schema";

type Issuance = IssuePurchaseOrder & { tx: Tx };

const receipt = {
  id: purchaseOrders.id,
  negotiationId: purchaseOrders.negotiationId,
  offerId: purchaseOrders.offerId,
  status: purchaseOrders.status,
  issuedAt: purchaseOrders.issuedAt,
};

export default class DrizzlePurchaseOrderRepository implements PurchaseOrderRepository {
  constructor(private readonly database: BrandScopedDatabase) {}

  withLockedNegotiation<T>({ work, ...input }: IssuanceTransaction<T>) {
    return this.database.run({
      brandId: input.brandId,
      work: async (tx) => {
        const issuance = { ...input, tx };
        await lockNegotiation(issuance);
        return work({
          existing: await findExistingOrder(issuance),
          loadSource: () => loadSource(issuance),
          save: (snapshot) => saveOrder({ ...issuance, snapshot }),
        });
      },
    });
  }
}

async function lockNegotiation({ tx, brandId, negotiationId }: Issuance) {
  const [record] = await tx
    .select({ id: negotiations.id })
    .from(negotiations)
    .where(byNegotiation({ brandId, id: negotiationId }))
    .for("update");
  if (!record) throw new NotFoundException("Negotiation not found");
}

async function findExistingOrder({ tx, brandId, negotiationId }: Issuance) {
  const [order] = await tx
    .select(receipt)
    .from(purchaseOrders)
    .where(
      and(eq(purchaseOrders.brandId, brandId), eq(purchaseOrders.negotiationId, negotiationId)),
    );
  return order;
}

async function loadSource(input: Issuance) {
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

function lockQuotation({ tx, brandId, offerId, negotiationId }: Issuance) {
  return tx
    .select({ supplierName: quotes.supplierName, line: quoteLines, productName: products.name })
    .from(offers)
    .innerJoin(
      negotiations,
      and(
        byNegotiation({ brandId, id: negotiationId }),
        eq(negotiations.recommendedOfferId, offers.id),
      ),
    )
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

async function saveOrder({
  tx,
  brandId,
  negotiationId,
  offerId,
  snapshot,
}: Issuance & {
  snapshot: PurchaseOrderSnapshot;
}) {
  const { lines, ...terms } = snapshot;
  const [order] = await tx
    .insert(purchaseOrders)
    .values({ brandId, negotiationId, offerId, ...terms })
    .returning(receipt);
  await tx.insert(purchaseOrderLines).values(
    lines.map((line) => ({
      ...line,
      quantity: String(line.quantity),
      brandId,
      purchaseOrderId: order.id,
    })),
  );
  return order;
}
