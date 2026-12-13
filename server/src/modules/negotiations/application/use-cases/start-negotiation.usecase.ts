import type {
  NegotiationKey,
  NegotiationRepository,
  StartNegotiation,
} from "../../domain/repositories/negotiation.repository.interface";

export interface NegotiationDependencies {
  repository: NegotiationRepository;
  enqueue: (key: NegotiationKey) => void;
}

export default class StartNegotiationUseCase {
  constructor(private readonly dependencies: NegotiationDependencies) {}

  async execute(input: StartNegotiation) {
    const negotiation = await this.dependencies.repository.start(input);
    if (negotiation.status === "ready") {
      this.dependencies.enqueue({ brandId: input.brandId, id: negotiation.id });
    }
    return negotiation;
  }
}
