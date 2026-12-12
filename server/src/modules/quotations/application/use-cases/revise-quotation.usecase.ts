import type {
  QuotationKey,
  QuotationRepository,
} from "../../domain/repositories/quotation.repository.interface";
import type { QuotationRevision } from "../../domain/types/quotation-revision";
import type GetQuotationUseCase from "./get-quotation.usecase";

export default class ReviseQuotationUseCase {
  constructor(
    private readonly dependencies: {
      repository: QuotationRepository;
      getQuotation: GetQuotationUseCase;
    },
  ) {}

  async execute({ revision, ...key }: QuotationKey & { revision: QuotationRevision }) {
    await this.dependencies.repository.revise({ ...key, revision });
    return this.dependencies.getQuotation.execute(key);
  }
}
