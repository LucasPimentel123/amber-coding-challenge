import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { rejectInvalidRequest } from "../../../../shared/interfaces/http/validation";
import type { BrandScopeEnv } from "../../../catalog/interfaces/http/brand-scope.middleware";
import type RetryNegotiationUseCase from "../../application/use-cases/retry-negotiation.usecase";
import type StartNegotiationUseCase from "../../application/use-cases/start-negotiation.usecase";
import type { NegotiationRepository } from "../../domain/repositories/negotiation.repository.interface";
import { negotiationRequest, startNegotiationRequest } from "./requests/negotiation.request";

export function negotiationRoutes({
  start,
  retry,
  repository,
}: {
  start: StartNegotiationUseCase;
  retry: RetryNegotiationUseCase;
  repository: NegotiationRepository;
}) {
  const validateId = zValidator("param", negotiationRequest, rejectInvalidRequest);
  return new Hono<BrandScopeEnv>()
    .post(
      "/negotiations",
      zValidator("json", startNegotiationRequest, rejectInvalidRequest),
      async (c) => {
        const data = await start.execute({ brandId: c.var.brand.id, ...c.req.valid("json") });
        return c.json({ data }, data.status === "ready" || data.status === "running" ? 202 : 200);
      },
    )
    .get("/negotiations/:negotiationId", validateId, async (c) => {
      const data = await repository.load({
        brandId: c.var.brand.id,
        id: c.req.valid("param").negotiationId,
      });
      return c.json({ data });
    })
    .post("/negotiations/:negotiationId/retry", validateId, async (c) => {
      const data = await retry.execute({
        brandId: c.var.brand.id,
        id: c.req.valid("param").negotiationId,
      });
      return c.json({ data }, 202);
    });
}
