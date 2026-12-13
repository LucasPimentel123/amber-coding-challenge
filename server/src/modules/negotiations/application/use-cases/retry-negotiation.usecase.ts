import type { NegotiationKey } from "../../domain/repositories/negotiation.repository.interface";
import type { NegotiationDependencies } from "./start-negotiation.usecase";

export default class RetryNegotiationUseCase {
  constructor(private readonly dependencies: NegotiationDependencies) {}

  async execute(key: NegotiationKey) {
    await this.dependencies.repository.retry(key);
    this.dependencies.enqueue(key);
    return { id: key.id, status: "ready" as const };
  }
}
