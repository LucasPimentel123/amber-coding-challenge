import { type SQL, inArray, sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  type PgTableExtraConfigValue,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { brandIsolationPolicy } from "../../../../shared/infrastructure/database/brand-isolation";
import { timestamps } from "../../../../shared/infrastructure/database/timestamps";
import {
  quotes,
  quoteScenarios,
} from "../../../quotations/infrastructure/database/quotations.schema";
import { SUPPLIER_PROFILES, type Supplier } from "../../domain/rules/supplier-profiles";
import type { Recommendation } from "../../domain/rules/recommendation";
import {
  DEFAULT_MAX_ROUNDS,
  MESSAGE_SENDERS,
  NEGOTIATION_STATUSES,
} from "../../domain/types/negotiation";

export const negotiations = pgTable(
  "negotiations",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    scenarioId: uuid().notNull(),
    buyerInstructions: text(),
    status: text({ enum: NEGOTIATION_STATUSES }).notNull().default("ready"),
    currentRound: integer().notNull().default(1),
    maxRounds: integer().notNull().default(DEFAULT_MAX_ROUNDS),
    finishJustification: text(),
    recommendedOfferId: uuid(),
    recommendation: jsonb().$type<Omit<Recommendation, "recommendedOfferId">>(),
    failure: text(),
    completedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t): PgTableExtraConfigValue[] => [
    foreignKey({
      name: "negotiations_recommended_offer_fk",
      columns: [t.brandId, t.recommendedOfferId],
      foreignColumns: [offers.brandId, offers.id],
    }).onDelete("restrict"),
    unique("negotiations_brand_id_id_key").on(t.brandId, t.id),
    unique("negotiations_brand_scenario_key").on(t.brandId, t.scenarioId),
    foreignKey({
      name: "negotiations_scenario_fk",
      columns: [t.brandId, t.scenarioId],
      foreignColumns: [quoteScenarios.brandId, quoteScenarios.id],
    }).onDelete("restrict"),
    check("negotiations_status_check", inArray(t.status, NEGOTIATION_STATUSES).inlineParams()),
    check("negotiations_round_check", sql`${t.currentRound} BETWEEN 1 AND ${t.maxRounds}`),
    check(
      "negotiations_completion_check",
      sql`(${t.status} = 'completed') = (${t.completedAt} IS NOT NULL)`,
    ),
    brandIsolationPolicy(t.brandId),
  ],
);

const supplierNumbers = SUPPLIER_PROFILES.map(({ supplier }) => supplier);

export const negotiationSuppliers = pgTable(
  "negotiation_suppliers",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    negotiationId: uuid().notNull(),
    supplier: integer().$type<Supplier>().notNull(),
    qualityRating: numeric({ mode: "number" }).notNull(),
    minimumPriceMultiplier: numeric({ mode: "number" }).notNull(),
    minimumLeadTimeDays: integer().notNull(),
    minimumPaymentTerms: text().notNull(),
    capacityPercent: integer().notNull().default(100),
    capacityChangedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    unique("negotiation_suppliers_brand_id_id_key").on(t.brandId, t.id),
    unique("negotiation_suppliers_number_key").on(t.brandId, t.negotiationId, t.supplier),
    foreignKey({
      name: "negotiation_suppliers_negotiation_fk",
      columns: [t.brandId, t.negotiationId],
      foreignColumns: [negotiations.brandId, negotiations.id],
    }).onDelete("restrict"),
    check(
      // Drizzle Kit push ignores changed CHECK expressions when the constraint name stays the same.
      `negotiation_suppliers_number_${supplierNumbers.join("_")}_check`,
      inArray(t.supplier, supplierNumbers).inlineParams(),
    ),
    check("negotiation_suppliers_capacity_check", sql`${t.capacityPercent} BETWEEN 0 AND 100`),
    brandIsolationPolicy(t.brandId),
  ],
);

export const negotiationMessages = pgTable(
  "negotiation_messages",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    negotiationSupplierId: uuid().notNull(),
    round: integer().notNull(),
    sender: text({ enum: MESSAGE_SENDERS }).notNull(),
    content: text().notNull(),
    strategy: text(),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    unique("negotiation_messages_turn_key").on(
      t.brandId,
      t.negotiationSupplierId,
      t.round,
      t.sender,
    ),
    unique("negotiation_messages_brand_id_id_key").on(t.brandId, t.id),
    foreignKey({
      name: "negotiation_messages_supplier_fk",
      columns: [t.brandId, t.negotiationSupplierId],
      foreignColumns: [negotiationSuppliers.brandId, negotiationSuppliers.id],
    }).onDelete("restrict"),
    index("negotiation_messages_conversation_idx").on(
      t.brandId,
      t.negotiationSupplierId,
      t.round,
      t.createdAt,
    ),
    check("negotiation_messages_round_check", sql`${t.round} > 0`),
    check("negotiation_messages_sender_check", inArray(t.sender, MESSAGE_SENDERS).inlineParams()),
    check("negotiation_messages_content_check", sql`btrim(${t.content}) <> ''`),
    brandIsolationPolicy(t.brandId),
  ],
);

export const offers = pgTable(
  "offers",
  {
    brandId: uuid().notNull(),
    id: uuid().primaryKey().defaultRandom(),
    messageId: uuid().notNull(),
    quoteId: uuid().notNull(),
    ineligibilityReasons: text().array().notNull(),
    eligible: boolean()
      .notNull()
      .generatedAlwaysAs((): SQL => sql`cardinality(${offers.ineligibilityReasons}) = 0`),
    ...timestamps,
  },
  (t) => [
    unique("offers_brand_id_id_key").on(t.brandId, t.id),
    unique("offers_brand_message_key").on(t.brandId, t.messageId),
    unique("offers_brand_quote_key").on(t.brandId, t.quoteId),
    foreignKey({
      name: "offers_message_fk",
      columns: [t.brandId, t.messageId],
      foreignColumns: [negotiationMessages.brandId, negotiationMessages.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "offers_quote_fk",
      columns: [t.brandId, t.quoteId],
      foreignColumns: [quotes.brandId, quotes.id],
    }).onDelete("restrict"),
    brandIsolationPolicy(t.brandId),
  ],
);

export type Negotiation = typeof negotiations.$inferSelect;
export type NegotiationSupplier = typeof negotiationSuppliers.$inferSelect;
export type NegotiationMessage = typeof negotiationMessages.$inferSelect;
export type Offer = typeof offers.$inferSelect;
