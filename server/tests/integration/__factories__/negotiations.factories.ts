import { eq } from "drizzle-orm";
import { createApp } from "../../../src/app";
import {
  BASELINE_SUPPLIER,
  SUPPLIER_PROFILES,
} from "../../../src/modules/negotiations/domain/rules/supplier-profiles";
import DrizzleNegotiationRepository from "../../../src/modules/negotiations/infrastructure/database/negotiation.repository";
import { createPurchaseOrdersModule } from "../../../src/modules/purchase-orders/purchase-orders.module";
import { db } from "../../../src/shared/infrastructure/database";
import BrandScopedDatabase from "../../../src/shared/infrastructure/database/brand-scoped-database";
import { quotes } from "../../../src/shared/infrastructure/database/schema";
import { createBrand, createProduct, createVariant } from "./catalog.factories";
import { createQuote, createQuoteLine, createQuoteScenario } from "./quotations.factories";
import FakeLlmService from "../__fakes__/llm.fakes";

export const note = "Prefer delivery within 30 days. Keep our budget private.";
export const finish = {
  name: "finishNegotiation",
  arguments: { justification: "No further concessions expected." },
};
export const contact = (supplierId: number) => ({
  name: "negotiateWithSupplier",
  arguments: {
    supplierId,
    strategy: `Private strategy for ${supplierId}`,
    message: `Request for ${supplierId}`,
  },
});
export const reply = (supplier: number, quantity = 100) => ({
  message: `Reply from ${supplier}`,
  offer: {
    markupPercent: "10",
    paymentTerms: "40/60",
    leadTimeDays: 35,
    quantities: [{ lineId: 1, quantity }],
  },
});
const suppliers = SUPPLIER_PROFILES.map(({ supplier }) => supplier);
const challengers = suppliers.filter((supplier) => supplier !== BASELINE_SUPPLIER);

export const round = (number: number, order: number[] = number === 1 ? challengers : suppliers) =>
  order.flatMap((id) => [contact(id), reply(id, id === 2 && number >= 2 ? 60 : 100)]);

export function recommend(winner: number | null, deadline?: number) {
  return ({ input }: { input: string }) => {
    const { offers }: { offers: { supplier: number; offerId: string; latest: boolean }[] } =
      JSON.parse(input);
    const latest = offers.filter((item) => item.latest);
    return {
      mandatoryConstraints: {
        maxLeadTimeDays: deadline ? { value: deadline, source: `within ${deadline} days` } : null,
        maxUpfrontPaymentPercent: null,
        maxTotalPrice: null,
        minQualityRating: null,
      },
      recommendedOfferId: latest.find((item) => item.supplier === winner)?.offerId ?? null,
      justification: winner ? "Best fit for the buyer." : "No supplier meets the deadline.",
      alternatives: latest
        .filter((item) => item.supplier !== winner)
        .map(({ offerId }) => ({ offerId, explanation: "Less suitable for the order." })),
    };
  };
}

export async function setupNegotiation(answers: unknown[]) {
  const llm = new FakeLlmService({ answers });
  const server = createApp({ llm });
  const { id: brandId, slug } = await createBrand();
  const product = await createProduct(brandId);
  const variant = await createVariant(brandId, product.id);
  const { id: quoteId } = await createQuote({ brandId, status: "extracted" });
  const { id: scenarioId } = await createQuoteScenario({
    brandId,
    quoteId,
    currency: "EUR",
    reviewedCurrency: "USD",
    reviewedLeadTime: "50 days",
    reviewedPaymentTerms: "33/33/33",
  });
  await createQuoteLine({
    brandId,
    scenarioId,
    productVariantId: variant.id,
    quantity: "50",
    reviewedQuantity: "100",
    unitPrice: "20",
    reviewedUnitPrice: "10",
    discountPercent: "10",
    reviewedDiscountPercent: "5",
  });
  await db
    .update(quotes)
    .set({ confirmedScenarioId: scenarioId, confirmedAt: new Date() })
    .where(eq(quotes.id, quoteId));
  const path = `/api/brands/${slug}/negotiations`;
  const request = async (url: string, init?: RequestInit) => {
    const response = await server.app.request(url, init);
    return { status: response.status, ...(await response.json()) };
  };
  const input = { scenarioId, buyerInstructions: note };
  const start = ({ buyerInstructions }: { buyerInstructions?: string } = input) =>
    request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenarioId, buyerInstructions }),
    });
  const repository = new DrizzleNegotiationRepository(
    new BrandScopedDatabase(db),
    createPurchaseOrdersModule().negotiationOrders,
  );
  const workspace = `/api/brands/${slug}/quotations/${quoteId}/negotiation`;
  return {
    ...server,
    slug,
    start,
    path,
    workspace,
    request,
    llm,
    repository,
    quoteId,
    key: { brandId, ...input },
  };
}
