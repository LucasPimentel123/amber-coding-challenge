import type { QuotationKey } from "../../domain/repositories/quotation.repository.interface";
import type { LogProcessingFailure } from "../../domain/services/processing-logger.service";
import type ProcessQuotationUseCase from "../use-cases/process-quotation.usecase";

export default class QuotationProcessor {
  private tail = Promise.resolve();

  constructor(
    private readonly dependencies: {
      processQuotation: ProcessQuotationUseCase;
      logFailure: LogProcessingFailure;
    },
  ) {}

  enqueue(key: QuotationKey) {
    const { processQuotation, logFailure } = this.dependencies;
    this.tail = this.tail
      .then(() => processQuotation.execute(key))
      .catch((error) => logFailure({ quotationId: key.id, stage: "record_failure", error }));
  }

  drained() {
    return this.tail;
  }
}
