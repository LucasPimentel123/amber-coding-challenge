import type {
  QuotationKey,
  QuotationQueries,
} from "../../domain/repositories/quotation.repository.interface";
import { reviewQuotation } from "../../domain/rules/review-quotation";

export default class GetQuotationUseCase {
  constructor(private readonly queries: QuotationQueries) {}

  async execute(key: QuotationKey) {
    return reviewQuotation(await this.queries.findById(key));
  }
}
