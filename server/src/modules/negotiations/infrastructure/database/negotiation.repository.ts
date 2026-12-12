import { and, eq } from "drizzle-orm";
import { ConflictException } from "../../../../shared/exceptions/conflict.exception";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type { Tx } from "../../../../shared/infrastructure/database";
import type BrandScopedDatabase from "../../../../shared/infrastructure/database/brand-scoped-database";
import {
  quotes,
  quoteScenarios,
} from "../../../quotations/infrastructure/database/quotations.schema";
import type {
  NegotiationRepository,
  StartNegotiation,
} from "../../domain/repositories/negotiation.repository.interface";
import { SUPPLIER_PROFILES, supplierTerms } from "../../domain/rules/supplier-profiles";
import { negotiations, negotiationSuppliers } from "./negotiations.schema";

export default class DrizzleNegotiationRepository implements NegotiationRepository {
  constructor(private readonly database: BrandScopedDatabase) {}

  start({ brandId, scenarioId, buyerInstructions }: StartNegotiation) {
    return this.database.run({
      brandId,
      work: async (tx) => {
        await requireConfirmedScenario({ tx, brandId, scenarioId });
        const [created] = await tx
          .insert(negotiations)
          .values({ brandId, scenarioId, buyerInstructions })
          .onConflictDoNothing({ target: [negotiations.brandId, negotiations.scenarioId] })
          .returning({ id: negotiations.id });
        if (!created) return existingNegotiation({ tx, brandId, scenarioId, buyerInstructions });

        const suppliers = SUPPLIER_PROFILES.map((profile) => ({
          brandId,
          negotiationId: created.id,
          ...supplierTerms({ profile, sample: Math.random() }),
        }));
        await tx.insert(negotiationSuppliers).values(suppliers);
        return created;
      },
    });
  }
}

async function requireConfirmedScenario({
  tx,
  brandId,
  scenarioId,
}: StartNegotiation & { tx: Tx }) {
  const [scenario] = await tx
    .select({ confirmedScenarioId: quotes.confirmedScenarioId })
    .from(quoteScenarios)
    .innerJoin(quotes, and(eq(quotes.brandId, brandId), eq(quotes.id, quoteScenarios.quoteId)))
    .where(and(eq(quoteScenarios.brandId, brandId), eq(quoteScenarios.id, scenarioId)));
  if (!scenario) throw new NotFoundException("Scenario not found");
  if (scenario.confirmedScenarioId !== scenarioId) {
    throw new ConflictException("Only a confirmed scenario can start a negotiation");
  }
}

async function existingNegotiation({
  tx,
  brandId,
  scenarioId,
  buyerInstructions,
}: StartNegotiation & { tx: Tx }) {
  const [existing] = await tx
    .select({ id: negotiations.id, instructions: negotiations.buyerInstructions })
    .from(negotiations)
    .where(and(eq(negotiations.brandId, brandId), eq(negotiations.scenarioId, scenarioId)));
  if (!existing || existing.instructions !== (buyerInstructions ?? null)) {
    throw new ConflictException(
      "This scenario already has a negotiation with different instructions",
    );
  }
  return { id: existing.id };
}
