import { and, count, desc, eq, sql } from "drizzle-orm";
import { pageOffset, toPagination } from "../../../../shared/domain/rules/pagination";
import type { PageRequest, Pagination } from "../../../../shared/domain/types/page";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
import { negotiations } from "../../../negotiations/infrastructure/database/negotiations.schema";
import {
  quotes,
  quoteScenarios,
} from "../../../quotations/infrastructure/database/quotations.schema";
import type {
  OrderExecution,
  PurchaseOrderRepository,
} from "../../domain/repositories/purchase-order.repository.interface";
import type {
  PurchaseOrder,
  PurchaseOrderKey,
  PurchaseOrderSummary,
} from "../../domain/types/purchase-order";
import { loadSource } from "./order-source";
import { purchaseOrderLines, purchaseOrders } from "./purchase-orders.schema";

type OrderRead = PurchaseOrderKey & { tx: Tx };

export default class DrizzlePurchaseOrderRepository implements PurchaseOrderRepository {
  constructor(private readonly database: BrandScopedDatabase) {}

  get(key: PurchaseOrderKey) {
    return this.database.run({
      brandId: key.brandId,
      work: (tx) => readOrder({ ...key, tx }),
    });
  }

  list({ brandId, ...page }: PageRequest & { brandId: string }) {
    return this.database.run({
      brandId,
      work: (tx) => readSummaries({ tx, brandId, ...page }),
    });
  }

  withLockedOrder({ work, ...key }: OrderExecution) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const order = await readOrder({ ...key, tx, lock: true });
        const { negotiationId, offerId } = order;
        return work({
          order,
          loadSource: () => loadSource({ tx, brandId: key.brandId, negotiationId, offerId }),
          issue: () => markIssued({ ...key, tx, order }),
        });
      },
    });
  }
}

export async function findOrderForNegotiation({
  tx,
  brandId,
  negotiationId,
}: {
  tx: Tx;
  brandId: string;
  negotiationId: string;
}) {
  const [order] = await tx
    .select({ id: purchaseOrders.id, status: purchaseOrders.status })
    .from(purchaseOrders)
    .where(
      and(eq(purchaseOrders.brandId, brandId), eq(purchaseOrders.negotiationId, negotiationId)),
    );
  return order;
}

function byOrder({ brandId, id }: PurchaseOrderKey) {
  return and(eq(purchaseOrders.brandId, brandId), eq(purchaseOrders.id, id));
}

async function readOrder({
  tx,
  brandId,
  id,
  lock = false,
}: OrderRead & { lock?: boolean }): Promise<PurchaseOrder> {
  const query = tx
    .select({ order: purchaseOrders, quotationId: quoteScenarios.quoteId })
    .from(purchaseOrders)
    .innerJoin(
      negotiations,
      and(eq(negotiations.brandId, brandId), eq(negotiations.id, purchaseOrders.negotiationId)),
    )
    .innerJoin(
      quoteScenarios,
      and(eq(quoteScenarios.brandId, brandId), eq(quoteScenarios.id, negotiations.scenarioId)),
    )
    .where(byOrder({ brandId, id }));
  const [record] = await (lock ? query.for("update", { of: purchaseOrders }) : query);
  if (!record) throw new NotFoundException("Purchase order not found");

  const { brandId: _, ...order } = record.order;
  const lines = await readLines({ tx, brandId, id });
  return { ...order, quotationId: record.quotationId, lines };
}

async function readSummaries({
  tx,
  brandId,
  ...page
}: PageRequest & { tx: Tx; brandId: string }): Promise<{
  data: PurchaseOrderSummary[];
  pagination: Pagination;
}> {
  const ofBrand = eq(purchaseOrders.brandId, brandId);
  const [{ total }] = await tx.select({ total: count() }).from(purchaseOrders).where(ofBrand);
  const basket = lineTotals({ tx, brandId });
  const rows = await tx
    .select({
      id: purchaseOrders.id,
      status: purchaseOrders.status,
      supplierName: purchaseOrders.supplierName,
      currency: purchaseOrders.currency,
      total: purchaseOrders.total,
      createdAt: purchaseOrders.createdAt,
      issuedAt: purchaseOrders.issuedAt,
      quotation: { id: quotes.id, fileName: quotes.fileName },
      lineCount: basket.lineCount,
      units: basket.units,
    })
    .from(purchaseOrders)
    .innerJoin(
      negotiations,
      and(eq(negotiations.brandId, brandId), eq(negotiations.id, purchaseOrders.negotiationId)),
    )
    .innerJoin(
      quoteScenarios,
      and(eq(quoteScenarios.brandId, brandId), eq(quoteScenarios.id, negotiations.scenarioId)),
    )
    .innerJoin(quotes, and(eq(quotes.brandId, brandId), eq(quotes.id, quoteScenarios.quoteId)))
    .innerJoin(basket, eq(basket.purchaseOrderId, purchaseOrders.id))
    .where(ofBrand)
    .orderBy(desc(purchaseOrders.createdAt), desc(purchaseOrders.id))
    .limit(page.pageSize)
    .offset(pageOffset(page));
  const data = rows.map((row) => ({ ...row, units: Number(row.units) }));
  return { data, pagination: toPagination({ ...page, total }) };
}

function lineTotals({ tx, brandId }: { tx: Tx; brandId: string }) {
  return tx
    .select({
      purchaseOrderId: purchaseOrderLines.purchaseOrderId,
      lineCount: count().as("line_count"),
      units: sql<string>`sum(${purchaseOrderLines.quantity})`.as("units"),
    })
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.brandId, brandId))
    .groupBy(purchaseOrderLines.purchaseOrderId)
    .as("line_totals");
}

async function readLines({ tx, brandId, id }: OrderRead) {
  const rows = await tx
    .select({
      position: purchaseOrderLines.position,
      productVariantId: purchaseOrderLines.productVariantId,
      sku: purchaseOrderLines.sku,
      description: purchaseOrderLines.description,
      quantity: purchaseOrderLines.quantity,
      unitPrice: purchaseOrderLines.unitPrice,
      discountPercent: purchaseOrderLines.discountPercent,
      total: purchaseOrderLines.total,
    })
    .from(purchaseOrderLines)
    .where(and(eq(purchaseOrderLines.brandId, brandId), eq(purchaseOrderLines.purchaseOrderId, id)))
    .orderBy(purchaseOrderLines.position);
  return rows.map((row) => ({ ...row, quantity: Number(row.quantity) }));
}

async function markIssued({ tx, order, ...key }: OrderRead & { order: PurchaseOrder }) {
  const [issued] = await tx
    .update(purchaseOrders)
    .set({ status: "issued", issuedAt: sql`now()` })
    .where(and(byOrder(key), eq(purchaseOrders.status, "draft")))
    .returning({ status: purchaseOrders.status, issuedAt: purchaseOrders.issuedAt });
  if (!issued) throw new Error("Locked purchase order is no longer a draft");
  return { ...order, ...issued };
}
