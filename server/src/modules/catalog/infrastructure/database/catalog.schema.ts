import {
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { brandIsolationPolicy } from "../../../../shared/infrastructure/database/brand-isolation";

// Two `drizzle-kit push` (0.31) behaviors make it report a false diff on every start:
// - Auto-generated constraint names keep camelCase keys even with `casing: "snake_case"`, so every
//   constraint and index here is named explicitly.
// - Composite keys are read back in table column order, not in declaration order, so `brand_id` is the
//   first column of every brand-scoped table.

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

const brandId = () =>
  uuid()
    .notNull()
    .references(() => brands.id, { onDelete: "restrict" });

export const brands = pgTable("brands", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique("brands_slug_key"),
  name: text().notNull(),
  ...timestamps,
});

export const products = pgTable(
  "products",
  {
    brandId: brandId(),
    id: uuid().primaryKey().defaultRandom(),
    code: text().notNull(),
    name: text(),
    ...timestamps,
  },
  (t) => [
    unique("products_brand_id_code_key").on(t.brandId, t.code),
    unique("products_brand_id_id_key").on(t.brandId, t.id),
    brandIsolationPolicy(t.brandId),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    brandId: brandId(),
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid().notNull(),
    sku: text().notNull(),
    color: text().notNull(),
    size: text(),
    ...timestamps,
  },
  (t) => [
    unique("product_variants_brand_id_sku_key").on(t.brandId, t.sku),
    unique("product_variants_brand_id_id_key").on(t.brandId, t.id),
    foreignKey({
      name: "product_variants_product_fk",
      columns: [t.brandId, t.productId],
      foreignColumns: [products.brandId, products.id],
    }).onDelete("restrict"),
    index("product_variants_product_id_idx").on(t.productId),
    brandIsolationPolicy(t.brandId),
  ],
);

export type Brand = typeof brands.$inferSelect;
export type Product = typeof products.$inferSelect;
export type ProductVariant = typeof productVariants.$inferSelect;
