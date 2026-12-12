import { BusinessRuleException } from "../../../../shared/exceptions/business-rule.exception";
import { NotFoundException } from "../../../../shared/exceptions/not-found.exception";
import type {
  QuotationKey,
  QuotationRepository,
  StoredQuotation,
} from "../../domain/repositories/quotation.repository.interface";
import { reviewedQuotation, reviewedScenario } from "../../domain/rules/review-quotation";
import { reviewScenario } from "../../domain/rules/review-scenario";
import type GetQuotationUseCase from "./get-quotation.usecase";

export default class ConfirmQuotationUseCase {
  constructor(
    private readonly dependencies: {
      repository: QuotationRepository;
      getQuotation: GetQuotationUseCase;
    },
  ) {}

  async execute({ scenarioId, ...key }: QuotationKey & { scenarioId: string }) {
    await this.dependencies.repository.confirm({
      ...key,
      scenarioId,
      ensureConfirmable: (quotation) => ensureConfirmable({ quotation, scenarioId }),
    });
    return this.dependencies.getQuotation.execute(key);
  }
}

function ensureConfirmable({
  quotation,
  scenarioId,
}: {
  quotation: StoredQuotation;
  scenarioId: string;
}) {
  const scenario = quotation.scenarios.find(({ id }) => id === scenarioId);
  if (!scenario) throw new NotFoundException("Scenario not found");
  const { blockers } = reviewScenario({
    quotation: reviewedQuotation(quotation),
    scenario: reviewedScenario(scenario),
  });
  if (blockers.length === 0) return;
  throw new BusinessRuleException(
    blockers.length === 1
      ? `Resolve 1 item before confirming the quote: ${blockers[0].message}.`
      : `Resolve ${blockers.length} items before confirming the quote.`,
  );
}
