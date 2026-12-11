import {
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

// Catalog model: see server/Decisions.md (001 to 004).
//
// Conventions for brand-scoped tables (they keep `drizzle-kit push` free of false diffs, see 004):
// - `brand_id` is the first column, so composite keys `(brand_id, …)` follow table order.
// - Constraint and index names are explicit and snake_case.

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

/** A product style, e.g. `OPP029` "Summit Light Insulated Pant". */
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
    // Target for composite foreign keys that keep children in the same brand.
    unique("products_brand_id_id_key").on(t.brandId, t.id),
  ],
);

/** A sellable SKU of a product, e.g. `OPP029-ICB-36-26`. */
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
    // Target for composite foreign keys from future brand-scoped children (quotation items, PO lines).
    unique("product_variants_brand_id_id_key").on(t.brandId, t.id),
    // The product must belong to the same brand as the variant.
    foreignKey({
      name: "product_variants_product_fk",
      columns: [t.brandId, t.productId],
      foreignColumns: [products.brandId, products.id],
    }).onDelete("restrict"),
    index("product_variants_product_id_idx").on(t.productId),
  ],
);

export type Brand = typeof brands.$inferSelect;
export type Product = typeof products.$inferSelect;
export type ProductVariant = typeof productVariants.$inferSelect;
