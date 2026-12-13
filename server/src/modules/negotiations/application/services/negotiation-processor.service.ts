import type { NegotiationKey } from "../../domain/repositories/negotiation.repository.interface";
import type RunNegotiationUseCase from "../use-cases/run-negotiation.usecase";

export default class NegotiationProcessor {
  private tail = Promise.resolve();

  constructor(private readonly runner: RunNegotiationUseCase) {}

  enqueue(key: NegotiationKey) {
    this.tail = this.tail
      .then(() => this.runner.execute(key))
      .catch(() => console.error({ event: "negotiation_processing_error", negotiationId: key.id }));
  }

  drained() {
    return this.tail;
  }
}
