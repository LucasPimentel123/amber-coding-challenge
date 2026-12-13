import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { pageOffset, toPagination } from "../../../../shared/domain/rules/pagination";
import type { PageRequest } from "../../../../shared/domain/types/page";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
import { inBatches } from "../../../../shared/infrastructure/database/in-batches";
import { productVariants } from "../../../catalog/infrastructure/database/catalog.schema";
import { selectVariants } from "../../../catalog/infrastructure/database/product.repository";
import type {
  QuotationKey,
  QuotationRepository,
  StoredQuotation,
  Upload,
} from "../../domain/repositories/quotation.repository.interface";
import { suggestSkus } from "../../domain/rules/suggest-skus";
import type {
  LineChanges,
  QuotationRevision,
  ScenarioChanges,
} from "../../domain/types/quotation-revision";
import { UPLOAD_STATUSES, type UploadStatus } from "../../domain/types/quotation-status";
import type { VerifiedQuotation, VerifiedScenario } from "../../domain/types/verified-quotation";
import { quoteLines, quotes, quoteScenarios } from "./quotations.schema";

const summary = {
  id: quotes.id,
  fileName: sql<string>`${quotes.fileName}`,
  supplierName: quotes.supplierName,
  quotedOn: quotes.quotedOn,
  status: sql<UploadStatus>`${quotes.status}`,
  extractionError: quotes.extractionError,
  confirmedAt: quotes.confirmedAt,
  createdAt: quotes.createdAt,
};

const listedSummary = {
  ...summary,
  supplierName: sql<
    string | null
  >`coalesce(${quotes.reviewedSupplierName}, ${quotes.supplierName})`.as("supplier_name"),
};

function uploadsForBrand({ brandId }: { brandId: string }) {
  return and(eq(quotes.brandId, brandId), inArray(quotes.status, UPLOAD_STATUSES));
}

function byId({ brandId, id }: QuotationKey) {
  return and(uploadsForBrand({ brandId }), eq(quotes.id, id));
}

function pending(key: QuotationKey) {
  return and(byId(key), eq(quotes.status, "processing"));
}

export default class DrizzleQuotationRepository implements QuotationRepository {
  constructor(private readonly database: BrandScopedDatabase) {}

  create({ brandId, fileName, content }: Upload) {
    return this.database.run({
      brandId,
      work: async (tx) => {
        const [created] = await tx
          .insert(quotes)
          .values({ brandId, fileName, originalFile: Buffer.from(content) })
          .onConflictDoNothing({ target: [quotes.brandId, quotes.fileHash] })
          .returning(summary);
        if (created) return { created: true, quotation: created };

        const hash = createHash("sha256").update(content).digest();
        const [quotation] = await tx
          .select(summary)
          .from(quotes)
          .where(and(eq(quotes.brandId, brandId), eq(quotes.fileHash, hash)));
        if (!quotation) throw new Error("Duplicate quotation could not be found");
        return { created: false, quotation };
      },
    });
  }

  retry(key: QuotationKey) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const [quotation] = await tx
          .update(quotes)
          .set({ status: "processing", extractionError: null })
          .where(and(byId(key), eq(quotes.status, "failed")))
          .returning(summary);
        if (quotation) return quotation;
        const [existing] = await tx.select({ id: quotes.id }).from(quotes).where(byId(key));
        if (!existing) throw new NotFoundException("Quotation not found");
        throw new ConflictException("Only failed quotations can be retried");
      },
    });
  }

  listPending({ brandId }: { brandId: string }) {
    return this.database.run({
      brandId,
      work: (tx) =>
        tx
          .select({ brandId: quotes.brandId, id: quotes.id })
          .from(quotes)
          .where(and(eq(quotes.brandId, brandId), eq(quotes.status, "processing")))
          .orderBy(asc(quotes.createdAt)),
    });
  }

  loadPending(key: QuotationKey) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const [row] = await tx
          .select({ content: quotes.originalFile })
          .from(quotes)
          .where(pending(key));
        return row?.content ?? undefined;
      },
    });
  }

  complete({ result, ...key }: QuotationKey & { result: VerifiedQuotation }) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const { scenarios, ...fields } = result;
        const [updated] = await tx
          .update(quotes)
          .set({ ...fields, status: "extracted" })
          .where(pending(key))
          .returning({ id: quotes.id });
        if (!updated) return;
        const variantIds = await findVariantIdsBySku({ tx, brandId: key.brandId, scenarios });
        const { scenarioRows, lineRows } = buildScenarioRows({ key, scenarios, variantIds });
        await inBatches({
          items: scenarioRows,
          run: (batch) => tx.insert(quoteScenarios).values(batch),
        });
        await inBatches({ items: lineRows, run: (batch) => tx.insert(quoteLines).values(batch) });
      },
    });
  }

  fail({ reason, ...key }: QuotationKey & { reason: string }) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        await tx
          .update(quotes)
          .set({ status: "failed", extractionError: reason })
          .where(pending(key));
      },
    });
  }

  list({ brandId, ...page }: PageRequest & { brandId: string }) {
    return this.database.run({
      brandId,
      work: async (tx) => {
        const filter = uploadsForBrand({ brandId });
        const [{ total }] = await tx.select({ total: count() }).from(quotes).where(filter);
        const data = await tx
          .select(listedSummary)
          .from(quotes)
          .where(filter)
          .orderBy(desc(quotes.createdAt), desc(quotes.id))
          .limit(page.pageSize)
          .offset(pageOffset(page));
        return { data, pagination: toPagination({ ...page, total }) };
      },
    });
  }

  findById(key: QuotationKey) {
    return this.database.run({ brandId: key.brandId, work: (tx) => readQuotation({ tx, key }) });
  }

  revise({ revision, ...key }: QuotationKey & { revision: QuotationRevision }) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        await lockEditable({ tx, key });
        switch (revision.target) {
          case "quotation":
            await tx
              .update(quotes)
              .set({ reviewedSupplierName: revision.supplierName })
              .where(byId(key));
            return;
          case "scenario":
            return reviseScenario({ tx, key, ...revision });
          case "line":
            return reviseLine({ tx, key, ...revision });
          default: {
            const _exhaustive: never = revision;
            return _exhaustive;
          }
        }
      },
    });
  }

  confirm({
    scenarioId,
    ensureConfirmable,
    ...key
  }: QuotationKey & {
    scenarioId: string;
    ensureConfirmable: (quotation: StoredQuotation) => void;
  }) {
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const locked = await lockQuotation({ tx, key });
        if (locked.status !== "extracted") {
          throw new ConflictException("Only extracted quotations can be confirmed");
        }
        if (locked.confirmedScenarioId === scenarioId) return;
        if (locked.confirmedScenarioId !== null) {
          throw new ConflictException("This quote is already confirmed with another scenario");
        }
        ensureConfirmable(await readQuotation({ tx, key }));
        await tx
          .update(quotes)
          .set({ confirmedScenarioId: scenarioId, confirmedAt: sql`now()` })
          .where(byId(key));
      },
    });
  }
}

async function lockQuotation({ tx, key }: { tx: Tx; key: QuotationKey }) {
  const [locked] = await tx
    .select({ status: quotes.status, confirmedScenarioId: quotes.confirmedScenarioId })
    .from(quotes)
    .where(byId(key))
    .for("update");
  if (!locked) throw new NotFoundException("Quotation not found");
  return locked;
}

async function lockEditable({ tx, key }: { tx: Tx; key: QuotationKey }) {
  const locked = await lockQuotation({ tx, key });
  if (locked.status !== "extracted") {
    throw new ConflictException("Only extracted quotations can be reviewed");
  }
  if (locked.confirmedScenarioId !== null) {
    throw new ConflictException("This quote is confirmed and can no longer be changed");
  }
}

function scenarioOf(key: QuotationKey) {
  return and(eq(quoteScenarios.brandId, key.brandId), eq(quoteScenarios.quoteId, key.id));
}

async function reviseScenario({
  tx,
  key,
  scenarioId,
  changes,
}: {
  tx: Tx;
  key: QuotationKey;
  scenarioId: string;
  changes: ScenarioChanges;
}) {
  const [updated] = await tx
    .update(quoteScenarios)
    .set({
      reviewedCurrency: changes.currency,
      reviewedPaymentTerms: changes.paymentTerms,
      reviewedLeadTime: changes.leadTime,
    })
    .where(and(scenarioOf(key), eq(quoteScenarios.id, scenarioId)))
    .returning({ id: quoteScenarios.id });
  if (!updated) throw new NotFoundException("Scenario not found");
}

async function reviseLine({
  tx,
  key,
  lineId,
  changes,
}: {
  tx: Tx;
  key: QuotationKey;
  lineId: string;
  changes: LineChanges;
}) {
  const [updated] = await tx
    .update(quoteLines)
    .set({
      productVariantId: await resolveVariant({ tx, brandId: key.brandId, changes }),
      reviewedQuantity: changes.quantity,
      reviewedUnitPrice: changes.unitPrice,
      reviewedDiscountPercent: changes.discountPercent,
    })
    .where(
      and(
        eq(quoteLines.brandId, key.brandId),
        eq(quoteLines.id, lineId),
        inArray(
          quoteLines.scenarioId,
          tx.select({ id: quoteScenarios.id }).from(quoteScenarios).where(scenarioOf(key)),
        ),
      ),
    )
    .returning({ id: quoteLines.id });
  if (!updated) throw new NotFoundException("Line not found");
}

async function resolveVariant({
  tx,
  brandId,
  changes: { productVariantId },
}: {
  tx: Tx;
  brandId: string;
  changes: LineChanges;
}) {
  if (productVariantId === undefined) return undefined;
  const ofBrand = eq(productVariants.brandId, brandId);
  if (productVariantId === null) {
    const exactMatch = tx
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(and(ofBrand, eq(productVariants.sku, quoteLines.quotedSku)));
    return sql`(${exactMatch})`;
  }
  const [variant] = await tx
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(and(ofBrand, eq(productVariants.id, productVariantId)));
  if (!variant) throw new NotFoundException("Product not found");
  return variant.id;
}

async function readQuotation({ tx, key }: { tx: Tx; key: QuotationKey }) {
  const [quotation] = await tx
    .select({
      ...summary,
      sourceCells: quotes.sourceCells,
      issues: quotes.issues,
      reviewedSupplierName: quotes.reviewedSupplierName,
      confirmedScenarioId: quotes.confirmedScenarioId,
    })
    .from(quotes)
    .where(byId(key));
  if (!quotation) throw new NotFoundException("Quotation not found");
  const scenarios = quotation.status === "extracted" ? await readScenarios({ tx, key }) : [];
  return { ...quotation, scenarios };
}

async function findVariantIdsBySku({
  tx,
  brandId,
  scenarios,
}: {
  tx: Tx;
  brandId: string;
  scenarios: VerifiedScenario[];
}) {
  const skus = new Set<string>();
  for (const { lines } of scenarios) {
    for (const { quotedSku } of lines) {
      if (quotedSku !== null) skus.add(quotedSku);
    }
  }
  if (!skus.size) return new Map<string, string>();
  const variants = await tx
    .select({ id: productVariants.id, sku: productVariants.sku })
    .from(productVariants)
    .where(and(eq(productVariants.brandId, brandId), inArray(productVariants.sku, [...skus])));
  return new Map(variants.map(({ sku, id }) => [sku, id]));
}

function buildScenarioRows({
  key,
  scenarios,
  variantIds,
}: {
  key: QuotationKey;
  scenarios: VerifiedScenario[];
  variantIds: ReadonlyMap<string, string>;
}) {
  const { brandId, id: quoteId } = key;
  const scenarioRows: (typeof quoteScenarios.$inferInsert)[] = [];
  const lineRows: (typeof quoteLines.$inferInsert)[] = [];
  for (const [index, { lines, ...fields }] of scenarios.entries()) {
    const scenarioId = randomUUID();
    scenarioRows.push({ brandId, quoteId, id: scenarioId, position: index + 1, ...fields });
    for (const [lineIndex, line] of lines.entries()) {
      lineRows.push({
        brandId,
        scenarioId,
        position: lineIndex + 1,
        ...line,
        productVariantId: line.quotedSku === null ? null : variantIds.get(line.quotedSku) ?? null,
      });
    }
  }
  return { scenarioRows, lineRows };
}

async function readScenarios({ tx, key }: { tx: Tx; key: QuotationKey }) {
  const { brandId, id } = key;
  const scenarios = await tx
    .select(scenarioFields)
    .from(quoteScenarios)
    .where(and(eq(quoteScenarios.brandId, brandId), eq(quoteScenarios.quoteId, id)))
    .orderBy(asc(quoteScenarios.position));
  const line = tx
    .select(lineFields)
    .from(quoteLines)
    .where(
      and(
        eq(quoteLines.brandId, brandId),
        inArray(
          quoteLines.scenarioId,
          scenarios.map((s) => s.id),
        ),
      ),
    )
    .as("line");
  const variant = selectVariants({ tx, brandId }).as("matchedVariant");
  const lines = await tx
    .select()
    .from(line)
    .leftJoin(variant, eq(variant.id, line.productVariantId))
    .orderBy(asc(line.position));
  const suggestions = await findSuggestions({ tx, brandId, lines });
  const grouped = Map.groupBy(lines, ({ line }) => line.scenarioId);
  return scenarios.map((scenario) => ({
    ...scenario,
    lines: (grouped.get(scenario.id) ?? []).map(
      ({ line: { scenarioId, productVariantId, ...fields }, matchedVariant }) => ({
        ...fields,
        matchedVariant,
        suggestedVariants: suggestions.get(fields.id) ?? [],
      }),
    ),
  }));
}

async function findSuggestions({
  tx,
  brandId,
  lines,
}: {
  tx: Tx;
  brandId: string;
  lines: { line: { id: string; quotedSku: string | null; productVariantId: string | null } }[];
}) {
  const candidates = new Map<string, string[]>();
  for (const { line } of lines) {
    if (line.productVariantId) continue;
    const skus = suggestSkus({ quotedSku: line.quotedSku });
    if (skus.length) candidates.set(line.id, skus);
  }
  const skus = [...new Set([...candidates.values()].flat())];
  const variants = skus.length
    ? await selectVariants({ tx, brandId, filter: inArray(productVariants.sku, skus) })
    : [];
  const bySku = new Map(variants.map((variant) => [variant.sku, variant]));
  return new Map(
    [...candidates].map(([id, codes]) => [id, codes.flatMap((sku) => bySku.get(sku) ?? [])]),
  );
}

const scenarioFields = {
  id: quoteScenarios.id,
  position: quoteScenarios.position,
  label: quoteScenarios.label,
  currency: quoteScenarios.currency,
  paymentTerms: quoteScenarios.paymentTerms,
  leadTime: quoteScenarios.leadTime,
  quotedTotal: quoteScenarios.quotedTotal,
  reviewedCurrency: quoteScenarios.reviewedCurrency,
  reviewedPaymentTerms: quoteScenarios.reviewedPaymentTerms,
  reviewedLeadTime: quoteScenarios.reviewedLeadTime,
  issues: quoteScenarios.issues,
  sourceCells: quoteScenarios.sourceCells,
};

const lineFields = {
  id: quoteLines.id,
  scenarioId: quoteLines.scenarioId,
  productVariantId: quoteLines.productVariantId,
  position: quoteLines.position,
  quotedSku: quoteLines.quotedSku,
  description: quoteLines.description,
  quantity: quoteLines.quantity,
  unitPrice: quoteLines.unitPrice,
  discountPercent: quoteLines.discountPercent,
  quotedTotal: quoteLines.quotedTotal,
  reviewedQuantity: quoteLines.reviewedQuantity,
  reviewedUnitPrice: quoteLines.reviewedUnitPrice,
  reviewedDiscountPercent: quoteLines.reviewedDiscountPercent,
  issues: quoteLines.issues,
  sourceCells: quoteLines.sourceCells,
};
