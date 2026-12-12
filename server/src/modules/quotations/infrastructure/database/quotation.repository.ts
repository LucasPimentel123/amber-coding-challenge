import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { pageOffset, toPagination } from "../../../../shared/domain/rules/pagination";
import type { PageRequest } from "../../../../shared/domain/types/page";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
import type {
  QuotationKey,
  QuotationRepository,
  Upload,
} from "../../domain/repositories/quotation.repository.interface";
import type { VerifiedQuotation, VerifiedScenario } from "../../domain/types/verified-quotation";
import { quoteLines, quotes, quoteScenarios } from "./quotations.schema";

const summary = {
  id: quotes.id,
  fileName: quotes.fileName,
  supplierName: quotes.supplierName,
  quotedOn: quotes.quotedOn,
  status: quotes.status,
  extractionError: quotes.extractionError,
  createdAt: quotes.createdAt,
};

function byId({ brandId, id }: QuotationKey) {
  return and(eq(quotes.brandId, brandId), eq(quotes.id, id));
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
        return row?.content;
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
        for (const [index, scenario] of scenarios.entries()) {
          await saveScenario({ tx, key, scenario, position: index + 1 });
        }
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
        const filter = eq(quotes.brandId, brandId);
        const [{ total }] = await tx.select({ total: count() }).from(quotes).where(filter);
        const data = await tx
          .select(summary)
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
    return this.database.run({
      brandId: key.brandId,
      work: async (tx) => {
        const [quotation] = await tx
          .select({
            ...summary,
            sourceCells: quotes.sourceCells,
            issues: quotes.issues,
          })
          .from(quotes)
          .where(byId(key));
        if (!quotation) throw new NotFoundException("Quotation not found");
        const scenarios = quotation.status === "extracted" ? await readScenarios({ tx, key }) : [];
        return { ...quotation, scenarios };
      },
    });
  }
}

async function saveScenario({
  tx,
  key,
  scenario,
  position,
}: {
  tx: Tx;
  key: QuotationKey;
  scenario: VerifiedScenario;
  position: number;
}) {
  const { lines, ...fields } = scenario;
  const { brandId, id: quoteId } = key;
  const [saved] = await tx
    .insert(quoteScenarios)
    .values({ brandId, quoteId, position, ...fields })
    .returning({ id: quoteScenarios.id });
  await tx.insert(quoteLines).values(
    lines.map((line, index) => ({
      brandId,
      scenarioId: saved.id,
      position: index + 1,
      ...line,
    })),
  );
}

async function readScenarios({ tx, key }: { tx: Tx; key: QuotationKey }) {
  const { brandId, id } = key;
  const scenarios = await tx
    .select(scenarioFields)
    .from(quoteScenarios)
    .where(and(eq(quoteScenarios.brandId, brandId), eq(quoteScenarios.quoteId, id)))
    .orderBy(asc(quoteScenarios.position));
  const lines = await tx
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
    .orderBy(asc(quoteLines.position));
  const grouped = Map.groupBy(lines, (line) => line.scenarioId);
  return scenarios.map((scenario) => ({
    ...scenario,
    lines: (grouped.get(scenario.id) ?? []).map(({ scenarioId, ...line }) => line),
  }));
}

const scenarioFields = {
  id: quoteScenarios.id,
  position: quoteScenarios.position,
  label: quoteScenarios.label,
  currency: quoteScenarios.currency,
  paymentTerms: quoteScenarios.paymentTerms,
  leadTime: quoteScenarios.leadTime,
  quotedTotal: quoteScenarios.quotedTotal,
  issues: quoteScenarios.issues,
  sourceCells: quoteScenarios.sourceCells,
};

const lineFields = {
  id: quoteLines.id,
  scenarioId: quoteLines.scenarioId,
  position: quoteLines.position,
  quotedSku: quoteLines.quotedSku,
  description: quoteLines.description,
  quantity: quoteLines.quantity,
  unitPrice: quoteLines.unitPrice,
  discountPercent: quoteLines.discountPercent,
  quotedTotal: quoteLines.quotedTotal,
  issues: quoteLines.issues,
  sourceCells: quoteLines.sourceCells,
};
