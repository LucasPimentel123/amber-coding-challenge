import { type SQL, inArray, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  type PgTableExtraConfigValue,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { brandIsolationPolicy } from "../../../../shared/infrastructure/database/brand-isolation";
import { timestamps } from "../../../../shared/infrastructure/database/timestamps";
import { brands, productVariants } from "../../../catalog/infrastructure/database/catalog.schema";
import type { SourceCells } from "../../domain/types/cell-reference";
import type { QuotationIssue } from "../../domain/types/quotation-issue";
import { QUOTATION_STATUSES } from "../../domain/types/quotation-status";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

function brandForeignKey({ name, brandId }: { name: string; brandId: AnyPgColumn }) {
  return foreignKey({ name, columns: [brandId], foreignColumns: [brands.id] }).onDelete("restrict");
}

function extractionMetadata<Field extends string>() {
  return {
    sourceCells: jsonb().$type<SourceCells<Field>>().notNull().default({}),
    issues: jsonb().$type<QuotationIssue[]>().notNull().default([]),
  };
}

const quoteFields = {
  supplierName: text(),
  quotedOn: date(),
};

export const quotes = pgTable(
  "quotes",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    fileName: text(),
    originalFile: bytea(),
    fileHash: bytea().generatedAlwaysAs((): SQL => sql`sha256(${quotes.originalFile})`),
    status: text({ enum: QUOTATION_STATUSES }).notNull().default("processing"),
    extractionError: text(),
    ...quoteFields,
    ...extractionMetadata<keyof typeof quoteFields>(),
    reviewedSupplierName: text(),
    confirmedScenarioId: uuid(),
    confirmedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t): PgTableExtraConfigValue[] => [
    brandForeignKey({ name: "quotes_brand_fk", brandId: t.brandId }),
    foreignKey({
      name: "quotes_confirmed_scenario_fk",
      columns: [t.brandId, t.confirmedScenarioId],
      foreignColumns: [quoteScenarios.brandId, quoteScenarios.id],
    }).onDelete("restrict"),
    check(
      "quotes_confirmation_check",
      sql`(${t.confirmedScenarioId} IS NULL) = (${t.confirmedAt} IS NULL)
          AND (${t.confirmedAt} IS NULL OR ${t.status} = 'extracted')`,
    ),
    unique("quotes_brand_id_id_key").on(t.brandId, t.id),
    unique("quotes_brand_id_file_hash_key").on(t.brandId, t.fileHash),
    check("quotes_allowed_status_check", inArray(t.status, QUOTATION_STATUSES).inlineParams()),
    check(
      "quotes_file_check",
      sql`(${t.fileName} IS NULL) = (${t.status} = 'negotiated')
          AND (${t.originalFile} IS NULL) = (${t.status} = 'negotiated')`,
    ),
    check(
      "quotes_extraction_error_check",
      sql`(${t.status} = 'failed' AND ${t.extractionError} IS NOT NULL AND btrim(${t.extractionError}) <> '')
          OR (${t.status} <> 'failed' AND ${t.extractionError} IS NULL)`,
    ),
    index("quotes_brand_id_created_at_id_idx").on(t.brandId, t.createdAt, t.id),
    brandIsolationPolicy(t.brandId),
  ],
);

const scenarioFields = {
  label: text(),
  currency: text(),
  paymentTerms: text(),
  leadTime: text(),
  quotedTotal: numeric(),
};

export const quoteScenarios = pgTable(
  "quote_scenarios",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    quoteId: uuid().notNull(),
    position: integer().notNull(),
    ...scenarioFields,
    ...extractionMetadata<keyof typeof scenarioFields>(),
    reviewedCurrency: text(),
    reviewedPaymentTerms: text(),
    reviewedLeadTime: text(),
    ...timestamps,
  },
  (t) => [
    brandForeignKey({ name: "quote_scenarios_brand_fk", brandId: t.brandId }),
    unique("quote_scenarios_brand_id_id_key").on(t.brandId, t.id),
    unique("quote_scenarios_brand_id_quote_id_position_key").on(t.brandId, t.quoteId, t.position),
    check("quote_scenarios_position_check", sql`${t.position} > 0`),
    foreignKey({
      name: "quote_scenarios_quote_fk",
      columns: [t.brandId, t.quoteId],
      foreignColumns: [quotes.brandId, quotes.id],
    }).onDelete("restrict"),
    brandIsolationPolicy(t.brandId),
  ],
);

const lineFields = {
  quotedSku: text(),
  description: text(),
  quantity: numeric(),
  unitPrice: numeric(),
  discountPercent: numeric(),
  quotedTotal: numeric(),
};

export const quoteLines = pgTable(
  "quote_lines",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    scenarioId: uuid().notNull(),
    productVariantId: uuid(),
    position: integer().notNull(),
    ...lineFields,
    ...extractionMetadata<keyof typeof lineFields>(),
    reviewedQuantity: numeric(),
    reviewedUnitPrice: numeric(),
    reviewedDiscountPercent: numeric(),
    ...timestamps,
  },
  (t) => [
    brandForeignKey({ name: "quote_lines_brand_fk", brandId: t.brandId }),
    unique("quote_lines_brand_id_scenario_id_position_key").on(t.brandId, t.scenarioId, t.position),
    check("quote_lines_position_check", sql`${t.position} > 0`),
    foreignKey({
      name: "quote_lines_scenario_fk",
      columns: [t.brandId, t.scenarioId],
      foreignColumns: [quoteScenarios.brandId, quoteScenarios.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "quote_lines_product_variant_fk",
      columns: [t.brandId, t.productVariantId],
      foreignColumns: [productVariants.brandId, productVariants.id],
    }).onDelete("restrict"),
    brandIsolationPolicy(t.brandId),
  ],
);

export type Quote = typeof quotes.$inferSelect;
export type QuoteScenario = typeof quoteScenarios.$inferSelect;
export type QuoteLine = typeof quoteLines.$inferSelect;
