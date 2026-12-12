import { LlmException, type LlmFailureReason } from "../../../../shared/exceptions/llm.exception";
import { UnreadableFileException } from "../../../../shared/exceptions/unreadable-file.exception";
import type {
  QuotationKey,
  QuotationRepository,
} from "../../domain/repositories/quotation.repository.interface";
import { checkQuotationConsistency } from "../../domain/rules/check-quotation-consistency";
import { verifyExtractedQuotation } from "../../domain/rules/verify-extracted-quotation";
import type QuotationExtractionService from "../services/quotation-extraction.service";
import type WorkbookIntakeService from "../services/workbook-intake.service";

const extractionErrors: Record<LlmFailureReason, string> = {
  not_configured: "The extraction service is not configured.",
  unavailable: "The extraction service is unavailable. Please try again later.",
  incomplete: "The extraction service returned an incomplete quotation.",
  refused: "The extraction service declined to process this workbook.",
  invalid_output: "The extraction service returned an invalid quotation.",
};

function failureReason(error: unknown) {
  if (error instanceof UnreadableFileException) return error.message;
  if (error instanceof LlmException) return extractionErrors[error.reason];
  console.error(
    "Unexpected quotation processing failure",
    error instanceof Error ? error.name : "unknown",
  );
  return "The quotation could not be processed. Please try again.";
}

export default class ProcessQuotationUseCase {
  constructor(
    private readonly dependencies: {
      repository: QuotationRepository;
      intake: WorkbookIntakeService;
      extraction: QuotationExtractionService;
    },
  ) {}

  async execute(key: QuotationKey) {
    const { repository, intake, extraction } = this.dependencies;
    try {
      const content = await repository.loadPending(key);
      if (!content) return;
      const { workbook, issues } = intake.load({ content });
      const quotation = await extraction.extract({ workbook });
      const verified = verifyExtractedQuotation({ workbook, quotation });
      const result = checkQuotationConsistency({ quotation: verified });
      await repository.complete({
        ...key,
        result: { ...result, issues: [...issues, ...result.issues] },
      });
    } catch (error) {
      await repository.fail({ ...key, reason: failureReason(error) });
    }
  }
}
