import type { LlmService } from "../../shared/domain/services/llm.service";
import { db } from "../../shared/infrastructure/database";
import BrandScopedDatabase from "../../shared/infrastructure/database/brand-scoped-database";
import BrandAgent from "./application/services/brand-agent.service";
import NegotiationProcessor from "./application/services/negotiation-processor.service";
import SupplierAgent from "./application/services/supplier-agent.service";
import RetryNegotiationUseCase from "./application/use-cases/retry-negotiation.usecase";
import RunNegotiationUseCase from "./application/use-cases/run-negotiation.usecase";
import StartNegotiationUseCase from "./application/use-cases/start-negotiation.usecase";
import DrizzleNegotiationRepository, {
  type NegotiationOrders,
} from "./infrastructure/database/negotiation.repository";
import { negotiationRoutes } from "./interfaces/http/negotiations.routes";

export function createNegotiationsModule({
  llm,
  orders,
}: {
  llm: LlmService;
  orders: NegotiationOrders;
}) {
  const repository = new DrizzleNegotiationRepository(new BrandScopedDatabase(db), orders);
  const runner = new RunNegotiationUseCase({
    repository,
    brandAgent: new BrandAgent(llm),
    supplierAgent: new SupplierAgent(llm),
  });
  const processor = new NegotiationProcessor(runner);
  const dependencies = { repository, enqueue: processor.enqueue.bind(processor) };
  return {
    routes: negotiationRoutes({
      repository,
      start: new StartNegotiationUseCase(dependencies),
      retry: new RetryNegotiationUseCase(dependencies),
    }),
    async recover({ brandId }: { brandId: string }) {
      for (const key of await repository.listPending({ brandId })) processor.enqueue(key);
    },
    drained: () => processor.drained(),
  };
}
