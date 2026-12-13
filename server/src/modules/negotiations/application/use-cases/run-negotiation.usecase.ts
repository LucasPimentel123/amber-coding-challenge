import { LlmException } from "../../../../shared/exceptions/llm.exception";
import type {
  NegotiationKey,
  NegotiationRepository,
} from "../../domain/repositories/negotiation.repository.interface";
import { nextAction } from "../../domain/rules/negotiation-progress";
import type { NegotiationState, Turn } from "../../domain/types/negotiation";
import type BrandAgent from "../services/brand-agent.service";
import type SupplierAgent from "../services/supplier-agent.service";

export default class RunNegotiationUseCase {
  constructor(
    private readonly dependencies: {
      repository: NegotiationRepository;
      brandAgent: BrandAgent;
      supplierAgent: SupplierAgent;
    },
  ) {}

  async execute(key: NegotiationKey) {
    const { repository, brandAgent } = this.dependencies;
    if (!(await repository.begin(key))) return;
    try {
      while (true) {
        const state = await repository.load(key);
        const decision = nextAction(state);
        if (decision.kind === "recommend") {
          const outcome = await brandAgent.recommend({ state });
          await repository.complete({ ...key, ...outcome });
          return;
        }
        if (decision.kind === "supplier") {
          await this.respond({ key, state, turn: decision.turn });
          continue;
        }
        const action = await brandAgent.decide({ state, decision });
        if (action.kind === "finish") {
          await repository.recordFinish({ ...key, justification: action.justification });
          continue;
        }
        await repository.recordRequest({ ...key, round: decision.round, ...action.request });
      }
    } catch (error) {
      const reason = error instanceof LlmException ? error.reason : "processing_error";
      console.error({ event: "negotiation_failed", negotiationId: key.id, reason });
      await repository.fail({ ...key, reason });
    }
  }

  private async respond({
    key,
    state,
    turn,
  }: {
    key: NegotiationKey;
    state: NegotiationState;
    turn: Turn;
  }) {
    const { repository, supplierAgent } = this.dependencies;
    const participant = { ...key, supplier: turn.supplier };
    const terms = await repository.privateTerms(participant);
    const reply = await supplierAgent.reply({ state, turn, terms });
    await repository.recordReply({ ...participant, round: turn.round, ...reply });
  }
}
