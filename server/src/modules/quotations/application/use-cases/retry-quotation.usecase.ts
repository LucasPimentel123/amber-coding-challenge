import type { QuotationKey } from "../../domain/repositories/quotation.repository.interface";
import type { UploadDependencies } from "./upload-quotation.usecase";

export default class RetryQuotationUseCase {
  constructor(private readonly dependencies: UploadDependencies) {}

  async execute(key: QuotationKey) {
    const quotation = await this.dependencies.repository.retry(key);
    this.dependencies.enqueue(key);
    return quotation;
  }
}
