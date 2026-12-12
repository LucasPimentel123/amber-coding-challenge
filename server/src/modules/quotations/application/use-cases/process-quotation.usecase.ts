import { LlmException, type LlmFailureReason } from "../../../../shared/exceptions/llm.exception";
import { UnreadableFileException } from "../../../../shared/exceptions/unreadable-file.exception";
import type {
  QuotationKey,
  QuotationRepository,
} from "../../domain/repositories/quotation.repository.interface";
import { checkQuotationConsistency } from "../../domain/rules/check-quotation-consistency";
import { verifyExtractedQuotation } from "../../domain/rules/verify-extracted-quotation";
import type {
  LogProcessingFailure,
  ProcessingStage,
} from "../../domain/services/processing-logger.service";
import type QuotationExtractionService from "../services/quotation-extraction.service";
import type WorkbookIntakeService from "../services/workbook-intake.service";

const extractionErrors: Record<LlmFailureReason, string> = {
  not_configured: "The extraction service is not configured.",
  unavailable: "The extraction service is unavailable. Please try again later.",
  incomplete: "The extraction service returned an incomplete quotation.",
  refused: "The extraction service declined to process this workbook.",
  invalid_output: "The extraction service returned an invalid quotation.",
};

function expectedFailureReason(error: unknown) {
  if (error instanceof UnreadableFileException) return error.message;
  if (error instanceof LlmException) return extractionErrors[error.reason];
}

export default class ProcessQuotationUseCase {
  constructor(
    private readonly dependencies: {
      repository: QuotationRepository;
      logFailure: LogProcessingFailure;
      intake: WorkbookIntakeService;
      extraction: QuotationExtractionService;
    },
  ) {}

  async execute(key: QuotationKey) {
    const { repository, intake, extraction, logFailure } = this.dependencies;
    let stage: ProcessingStage = "load";
    try {
      const content = await repository.loadPending(key);
      if (!content) return;
      stage = "read";
      const { workbook, issues } = intake.load({ content });
      stage = "extract";
      const quotation = await extraction.extract({ workbook });
      stage = "verify";
      const verified = verifyExtractedQuotation({ workbook, quotation });
      stage = "check_consistency";
      const result = checkQuotationConsistency({ quotation: verified });
      stage = "save";
      await repository.complete({
        ...key,
        result: { ...result, issues: [...issues, ...result.issues] },
      });
    } catch (error) {
      const reason = expectedFailureReason(error);
      if (reason === undefined) logFailure({ quotationId: key.id, stage, error });
      await repository.fail({
        ...key,
        reason: reason ?? "The quotation could not be processed. Please try again.",
      });
    }
  }
}
