import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { rejectInvalidRequest } from "../../../../shared/interfaces/http/validation";
import type { BrandScopeEnv } from "../../../catalog/interfaces/http/brand-scope.middleware";
import type RetryNegotiationUseCase from "../../application/use-cases/retry-negotiation.usecase";
import type StartNegotiationUseCase from "../../application/use-cases/start-negotiation.usecase";
import type { NegotiationRepository } from "../../domain/repositories/negotiation.repository.interface";
import type { NegotiationStatus } from "../../domain/types/negotiation";
import { negotiationRequest, startNegotiationRequest } from "./requests/negotiation.request";

interface NegotiationRouteDependencies {
  start: StartNegotiationUseCase;
  retry: RetryNegotiationUseCase;
  repository: NegotiationRepository;
}

export function negotiationRoutes({ start, retry, repository }: NegotiationRouteDependencies) {
  const validateStart = zValidator("json", startNegotiationRequest, rejectInvalidRequest);
  const validateId = zValidator("param", negotiationRequest, rejectInvalidRequest);

  return new Hono<BrandScopeEnv>()
    .post("/negotiations", validateStart, async (c) => {
      const negotiation = await start.execute({
        brandId: c.var.brand.id,
        ...c.req.valid("json"),
      });
      return c.json({ data: negotiation }, startResponseStatus(negotiation));
    })
    .get("/negotiations/:negotiationId", validateId, async (c) => {
      const negotiation = await repository.load({
        brandId: c.var.brand.id,
        id: c.req.valid("param").negotiationId,
      });
      return c.json({ data: negotiation });
    })
    .post("/negotiations/:negotiationId/retry", validateId, async (c) => {
      const negotiation = await retry.execute({
        brandId: c.var.brand.id,
        id: c.req.valid("param").negotiationId,
      });
      return c.json({ data: negotiation }, 202);
    });
}

function startResponseStatus({ status }: { status: NegotiationStatus }): 200 | 202 {
  switch (status) {
    case "ready":
    case "running":
      return 202;
    case "completed":
    case "failed":
      return 200;
  }
}
