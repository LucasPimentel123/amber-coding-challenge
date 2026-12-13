import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { brandIsolationPolicy } from "../../../../shared/infrastructure/database/brand-isolation";
import { productVariants } from "../../../catalog/infrastructure/database/catalog.schema";
import {
  negotiations,
  offers,
} from "../../../negotiations/infrastructure/database/negotiations.schema";

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    negotiationId: uuid().notNull(),
    offerId: uuid().notNull(),
    supplierName: text().notNull(),
    currency: text().notNull(),
    total: numeric().notNull(),
    leadTime: text().notNull(),
    paymentTerms: text().notNull(),
    status: text({ enum: ["draft", "issued"] })
      .notNull()
      .default("draft"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    issuedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    unique("purchase_orders_brand_id_id_key").on(t.brandId, t.id),
    unique("purchase_orders_brand_negotiation_key").on(t.brandId, t.negotiationId),
    foreignKey({
      name: "purchase_orders_negotiation_fk",
      columns: [t.brandId, t.negotiationId],
      foreignColumns: [negotiations.brandId, negotiations.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "purchase_orders_offer_fk",
      columns: [t.brandId, t.offerId],
      foreignColumns: [offers.brandId, offers.id],
    }).onDelete("restrict"),
    check(
      "purchase_orders_issuance_check",
      sql`(${t.status} = 'draft' AND ${t.issuedAt} IS NULL)
          OR (${t.status} = 'issued' AND ${t.issuedAt} IS NOT NULL)`,
    ),
    check("purchase_orders_total_check", sql`${t.total} >= 0`),
    brandIsolationPolicy(t.brandId),
  ],
);

export const purchaseOrderLines = pgTable(
  "purchase_order_lines",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    purchaseOrderId: uuid().notNull(),
    productVariantId: uuid().notNull(),
    position: integer().notNull(),
    sku: text().notNull(),
    description: text(),
    quantity: numeric().notNull(),
    unitPrice: numeric().notNull(),
    discountPercent: numeric(),
    total: numeric().notNull(),
  },
  (t) => [
    unique("purchase_order_lines_position_key").on(t.brandId, t.purchaseOrderId, t.position),
    foreignKey({
      name: "purchase_order_lines_order_fk",
      columns: [t.brandId, t.purchaseOrderId],
      foreignColumns: [purchaseOrders.brandId, purchaseOrders.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "purchase_order_lines_variant_fk",
      columns: [t.brandId, t.productVariantId],
      foreignColumns: [productVariants.brandId, productVariants.id],
    }).onDelete("restrict"),
    check("purchase_order_lines_quantity_check", sql`${t.quantity} > 0`),
    check("purchase_order_lines_price_check", sql`${t.unitPrice} > 0 AND ${t.total} >= 0`),
    check("purchase_order_lines_discount_check", sql`${t.discountPercent} BETWEEN 0 AND 100`),
    brandIsolationPolicy(t.brandId),
  ],
);
