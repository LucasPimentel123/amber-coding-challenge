import * as z from "zod";
import type {
  LlmService,
  ToolCall,
  ToolDefinition,
} from "../../../../shared/domain/services/llm.service";
import { LlmException } from "../../../../shared/exceptions/llm.exception";
import type { BrandDecision } from "../../domain/rules/negotiation-progress";
import {
  compareOffers,
  recommendationResponse,
  validateRecommendation,
  type Recommendation,
} from "../../domain/rules/recommendation";
import type { BrandRequest, NegotiationState } from "../../domain/types/negotiation";
import {
  capacityInstructions,
  negotiationInstructions,
  recommendationInstructions,
} from "./brand-agent.prompts";
import { withCorrection } from "./with-correction";

const negotiate = "negotiateWithSupplier";
const finish = "finishNegotiation";
const text = z.string().trim().min(1);
const finishParameters = z.object({ justification: text });

type Action =
  | { kind: "contact"; request: BrandRequest }
  | { kind: "finish"; justification: string };

interface DecisionInput {
  state: NegotiationState;
  decision: BrandDecision;
}

type MandatoryConstraints = Recommendation["mandatoryConstraints"];

export default class BrandAgent {
  constructor(private readonly llm: LlmService) {}

  decide({ state, decision }: DecisionInput): Promise<Action> {
    const tools = buildDecisionTools(decision);
    const instructions = instructionsForCurrentCapacity(state);
    const history = buildToolHistory(state);

    return withCorrection(async (correction) => {
      const call = await this.llm.generateToolCall({
        instructions,
        user: state.buyerInstructions,
        history,
        tools: tools.definitions,
        context: buildDecisionContext({ state, decision, correction }),
      });
      return parseBrandAction({ call, tools });
    });
  }

  recommend({ state }: { state: NegotiationState }) {
    const context = buildRecommendationContext(state);
    const { buyerInstructions } = state;
    let confirmedConstraints: MandatoryConstraints | undefined;

    return withCorrection(async (correction) => {
      const recommendation = await this.requestRecommendation({
        context,
        buyerInstructions,
        confirmedConstraints,
        correction,
      });
      const result = validateRecommendation({
        recommendation,
        offers: context.offers,
        buyerInstructions,
      });
      if ("error" in result) {
        confirmedConstraints = result.constraints;
        throw new LlmException({ reason: "invalid_output", message: result.error });
      }
      return result;
    });
  }

  private async requestRecommendation({
    context,
    buyerInstructions,
    confirmedConstraints,
    correction,
  }: {
    context: ReturnType<typeof buildRecommendationContext>;
    buyerInstructions: string | null;
    confirmedConstraints?: MandatoryConstraints;
    correction?: string;
  }) {
    const response = await this.llm.generateStructured({
      instructions: recommendationInstructions,
      user: buyerInstructions,
      input: JSON.stringify({ ...context, mandatoryConstraints: confirmedConstraints, correction }),
      schema: recommendationResponse,
      schemaName: "supplier_recommendation",
    });
    if (!confirmedConstraints) return response;
    return { ...response, mandatoryConstraints: confirmedConstraints };
  }
}

function buildDecisionTools({ available, canFinish }: BrandDecision) {
  const contactParameters = z.object({
    supplierId: z.literal(available),
    strategy: text,
    message: text,
  });
  const definitions: ToolDefinition[] = [
    {
      name: negotiate,
      description: "Send one supplier a request. Only message is shared with the supplier.",
      parameters: contactParameters,
    },
  ];
  if (canFinish) {
    definitions.push({
      name: finish,
      description: "End negotiations now. Explain why another round would not improve the deal.",
      parameters: finishParameters,
    });
  }
  return { definitions, contactParameters, canFinish };
}

function instructionsForCurrentCapacity({ suppliers }: NegotiationState) {
  const capacityChanged = suppliers.some((supplier) => supplier.capacityChangedAt);
  if (!capacityChanged) return negotiationInstructions;
  return `${negotiationInstructions}\n\n${capacityInstructions}`;
}

function buildToolHistory({ turns }: NegotiationState) {
  return turns.map(({ id, round, supplier, message, strategy, reply }) => ({
    id,
    name: negotiate,
    arguments: { supplierId: supplier, message, strategy },
    result: JSON.stringify({ round, message: reply?.message, offer: reply?.offer }),
  }));
}

function buildDecisionContext({
  state,
  decision,
  correction,
}: DecisionInput & { correction?: string }) {
  const { baseline, suppliers, maxRounds } = state;
  return JSON.stringify({ baseline, suppliers, maxRounds, nextAction: decision, correction });
}

function parseBrandAction({
  call,
  tools,
}: {
  call: ToolCall;
  tools: ReturnType<typeof buildDecisionTools>;
}): Action {
  switch (call.name) {
    case finish: {
      if (!tools.canFinish) break;
      const result = finishParameters.safeParse(call.arguments);
      if (!result.success) break;
      return { kind: "finish", justification: result.data.justification };
    }
    case negotiate: {
      const result = tools.contactParameters.safeParse(call.arguments);
      if (!result.success) break;
      const { supplierId, strategy, message } = result.data;
      return { kind: "contact", request: { supplier: supplierId, strategy, message } };
    }
  }

  throw LlmException.invalidOutput({ schemaName: "brand_action", cause: "Invalid tool call" });
}

function buildRecommendationContext(state: NegotiationState) {
  const { baseline, suppliers, turns, finishJustification } = state;
  const conversation = turns.map(({ round, supplier, message, strategy, reply }) => ({
    round,
    supplier,
    message,
    strategy,
    response: reply?.message,
  }));
  return { baseline, suppliers, conversation, offers: compareOffers(state), finishJustification };
}
