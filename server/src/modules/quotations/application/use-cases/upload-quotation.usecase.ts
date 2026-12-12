import type {
  QuotationKey,
  QuotationRepository,
  Upload,
} from "../../domain/repositories/quotation.repository.interface";

export interface UploadDependencies {
  repository: QuotationRepository;
  enqueue: (key: QuotationKey) => void;
}

export default class UploadQuotationUseCase {
  constructor(private readonly dependencies: UploadDependencies) {}

  async execute(input: Upload) {
    const { created, quotation } = await this.dependencies.repository.create(input);
    if (created) this.dependencies.enqueue({ brandId: input.brandId, id: quotation.id });
    return quotation;
  }
}
