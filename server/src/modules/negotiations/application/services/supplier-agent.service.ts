import type { LlmService } from "../../../../shared/domain/services/llm.service";
import { LlmException } from "../../../../shared/exceptions/llm.exception";
import { capacityForTurn } from "../../domain/rules/capacity";
import { assessOffer, supplierPrices, supplierResponse } from "../../domain/rules/offer";
import { BASELINE_SUPPLIER } from "../../domain/rules/supplier-profiles";
import type { NegotiationState, PrivateTerms, Turn } from "../../domain/types/negotiation";
import { supplierInstructions } from "./supplier-agent.prompts";
import { withCorrection } from "./with-correction";

interface ReplyInput {
  state: NegotiationState;
  turn: Turn;
  terms: PrivateTerms;
}

export default class SupplierAgent {
  constructor(private readonly llm: LlmService) {}

  reply({ state, turn, terms }: ReplyInput) {
    const { baseline } = state;
    const { capacity, capacityChange } = capacityForTurn({ state, turn });
    const context = buildReplyContext({ state, turn, terms, capacity, capacityChange });

    return withCorrection(async (correction) => {
      const response = await this.requestOffer({ context, correction });
      const result = assessOffer({
        baseline,
        prices: context.lines,
        capacity,
        proposal: response.offer,
      });
      if ("error" in result) {
        throw new LlmException({ reason: "invalid_output", message: result.error });
      }

      const { openingStatement } = context;
      const message = openingStatement
        ? `${openingStatement} ${response.message}`
        : response.message;
      return { message, offer: result.offer, capacityChange };
    });
  }

  private requestOffer({
    context,
    correction,
  }: {
    context: ReturnType<typeof buildReplyContext>;
    correction?: string;
  }) {
    return this.llm.generateStructured({
      instructions: supplierInstructions,
      input: JSON.stringify({ ...context, correction }),
      schema: supplierResponse,
      schemaName: "supplier_response",
    });
  }
}

function buildReplyContext({
  state,
  turn,
  terms,
  capacity,
  capacityChange,
}: ReplyInput & ReturnType<typeof capacityForTurn>) {
  const { baseline, turns } = state;
  const { supplier, round } = turn;
  const openingStatement = capacityChange
    ? `Our capacity has changed. We can now supply at most ${capacity.capacityPercent}% of your order (${capacity.maxUnits} of ${capacity.requestedUnits} units).`
    : undefined;

  return {
    supplier,
    round,
    currency: baseline.currency,
    lines: supplierPrices({ baseline, multiplier: terms.minimumPriceMultiplier }),
    ...capacity,
    openingStatement,
    minimumLeadTimeDays: terms.minimumLeadTimeDays,
    minimumPaymentTerms: terms.minimumPaymentTerms,
    originalOffer: supplier === BASELINE_SUPPLIER ? baseline : undefined,
    conversation: supplierConversation({ turns, supplier }),
  };
}

function supplierConversation({ turns, supplier }: { turns: Turn[]; supplier: Turn["supplier"] }) {
  return turns
    .filter((turn) => turn.supplier === supplier)
    .map(({ round, message, reply }) => ({
      round,
      buyer: message,
      answer: reply?.message,
      offer: reply && {
        lines: reply.offer.lines,
        total: reply.offer.total,
        leadTime: reply.offer.leadTime,
        paymentTerms: reply.offer.paymentTerms,
      },
    }));
}
