import type ProcessQuotationUseCase from "../../application/use-cases/process-quotation.usecase";
import type { QuotationKey } from "../../domain/repositories/quotation.repository.interface";

export default class QuotationProcessor {
  private tail = Promise.resolve();

  constructor(private readonly processQuotation: ProcessQuotationUseCase) {}

  enqueue(key: QuotationKey) {
    this.tail = this.tail
      .then(() => this.processQuotation.execute(key))
      .catch(() => console.error("Could not record quotation failure", key.id));
  }

  drained() {
    return this.tail;
  }
}
