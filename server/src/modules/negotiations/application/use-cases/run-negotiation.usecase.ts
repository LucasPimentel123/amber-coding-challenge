import { LlmException } from "../../../../shared/exceptions/llm.exception";
import type {
  NegotiationKey,
  NegotiationRepository,
} from "../../domain/repositories/negotiation.repository.interface";
import { nextAction, type BrandDecision } from "../../domain/rules/negotiation-progress";
import type { NegotiationState, Turn } from "../../domain/types/negotiation";
import type BrandAgent from "../services/brand-agent.service";
import type SupplierAgent from "../services/supplier-agent.service";

interface NegotiationContext {
  key: NegotiationKey;
  state: NegotiationState;
}

export default class RunNegotiationUseCase {
  constructor(
    private readonly dependencies: {
      repository: NegotiationRepository;
      brandAgent: BrandAgent;
      supplierAgent: SupplierAgent;
    },
  ) {}

  async execute(key: NegotiationKey) {
    const started = await this.dependencies.repository.begin(key);
    if (!started) return;

    try {
      await this.runUntilComplete(key);
    } catch (error) {
      await this.recordFailure({ key, error });
    }
  }

  private async runUntilComplete(key: NegotiationKey) {
    while (true) {
      const state = await this.dependencies.repository.load(key);
      const action = nextAction(state);

      switch (action.kind) {
        case "brand":
          await this.runBrandTurn({ key, state, decision: action });
          break;
        case "supplier":
          await this.runSupplierTurn({ key, state, turn: action.turn });
          break;
        case "recommend":
          return this.completeWithRecommendation({ key, state });
      }
    }
  }

  private async runBrandTurn({
    key,
    state,
    decision,
  }: NegotiationContext & { decision: BrandDecision }) {
    const { repository, brandAgent } = this.dependencies;
    const action = await brandAgent.decide({ state, decision });
    if (action.kind === "finish") {
      return repository.recordFinish({ ...key, justification: action.justification });
    }
    await repository.recordRequest({ ...key, round: decision.round, ...action.request });
  }

  private async runSupplierTurn({ key, state, turn }: NegotiationContext & { turn: Turn }) {
    const { repository, supplierAgent } = this.dependencies;
    const participant = { ...key, supplier: turn.supplier };
    const terms = await repository.privateTerms(participant);
    const reply = await supplierAgent.reply({ state, turn, terms });
    await repository.recordReply({ ...participant, round: turn.round, ...reply });
  }

  private async completeWithRecommendation({ key, state }: NegotiationContext) {
    const { repository, brandAgent } = this.dependencies;
    const outcome = await brandAgent.recommend({ state });
    await repository.complete({ ...key, ...outcome });
  }

  private async recordFailure({ key, error }: { key: NegotiationKey; error: unknown }) {
    const reason = error instanceof LlmException ? error.reason : "processing_error";
    console.error({ event: "negotiation_failed", negotiationId: key.id, reason });
    await this.dependencies.repository.fail({ ...key, reason });
  }
}
