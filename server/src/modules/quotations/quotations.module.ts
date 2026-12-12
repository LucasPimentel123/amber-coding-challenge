import type { LlmService } from "../../shared/domain/services/llm.service";
import { db } from "../../shared/infrastructure/database";
import BrandScopedDatabase from "../../shared/infrastructure/database/brand-scoped-database";
import { createLlmService, LLM_PROVIDERS } from "../../shared/infrastructure/llm";
import QuotationExtractionService from "./application/services/quotation-extraction.service";
import QuotationProcessor from "./application/services/quotation-processor.service";
import WorkbookIntakeService from "./application/services/workbook-intake.service";
import ConfirmQuotationUseCase from "./application/use-cases/confirm-quotation.usecase";
import GetQuotationUseCase from "./application/use-cases/get-quotation.usecase";
import ProcessQuotationUseCase from "./application/use-cases/process-quotation.usecase";
import RetryQuotationUseCase from "./application/use-cases/retry-quotation.usecase";
import ReviseQuotationUseCase from "./application/use-cases/revise-quotation.usecase";
import UploadQuotationUseCase from "./application/use-cases/upload-quotation.usecase";
import DrizzleQuotationRepository from "./infrastructure/database/quotation.repository";
import { logProcessingFailure } from "./infrastructure/log-processing-failure";
import XlsxWorkbookReader from "./infrastructure/xlsx/xlsx-workbook-reader";
import { quotationRoutes } from "./interfaces/http/quotations.routes";

export function createQuotationsModule({
  llm = createLlmService({ provider: LLM_PROVIDERS.openai }),
}: {
  llm?: LlmService;
} = {}) {
  const repository = new DrizzleQuotationRepository(new BrandScopedDatabase(db));
  const processQuotation = new ProcessQuotationUseCase({
    logFailure: logProcessingFailure,
    repository,
    intake: new WorkbookIntakeService({ workbookReader: new XlsxWorkbookReader() }),
    extraction: new QuotationExtractionService({ llm }),
  });
  const processor = new QuotationProcessor({ processQuotation, logFailure: logProcessingFailure });
  const dependencies = { repository, enqueue: processor.enqueue.bind(processor) };
  const getQuotation = new GetQuotationUseCase(repository);

  return {
    routes: quotationRoutes({
      upload: new UploadQuotationUseCase(dependencies),
      retry: new RetryQuotationUseCase(dependencies),
      queries: repository,
      getQuotation,
      revise: new ReviseQuotationUseCase({ repository, getQuotation }),
      confirm: new ConfirmQuotationUseCase({ repository, getQuotation }),
    }),
    async recover({ brandId }: { brandId: string }) {
      for (const key of await repository.listPending({ brandId })) processor.enqueue(key);
    },
    drained: () => processor.drained(),
  };
}
