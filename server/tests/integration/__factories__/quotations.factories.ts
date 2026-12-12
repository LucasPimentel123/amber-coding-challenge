import { db } from "../../../src/shared/infrastructure/database";
import { quoteLines, quotes, quoteScenarios } from "../../../src/shared/infrastructure/database/schema";

type NewQuote = typeof quotes.$inferInsert;
type NewScenario = typeof quoteScenarios.$inferInsert;
type NewLine = typeof quoteLines.$inferInsert;

export async function createQuote(input: Pick<NewQuote, "brandId"> & Partial<NewQuote>) {
  const [quote] = await db
    .insert(quotes)
    .values({ fileName: "supplier.xlsx", originalFile: Buffer.from("PK"), ...input })
    .returning();
  return quote;
}

export async function createQuoteScenario(
  input: Pick<NewScenario, "brandId" | "quoteId"> & Partial<NewScenario>,
) {
  const [scenario] = await db.insert(quoteScenarios).values({ position: 1, ...input }).returning();
  return scenario;
}

export async function createQuoteLine(
  input: Pick<NewLine, "brandId" | "scenarioId"> & Partial<NewLine>,
) {
  const [line] = await db.insert(quoteLines).values({ position: 1, ...input }).returning();
  return line;
}
