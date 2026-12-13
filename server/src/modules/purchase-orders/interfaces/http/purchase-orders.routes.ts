import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { rejectInvalidRequest } from "../../../../shared/interfaces/http/validation";
import type { BrandScopeEnv } from "../../../catalog/interfaces/http/brand-scope.middleware";
import type ExecutePurchaseOrderUseCase from "../../application/use-cases/execute-purchase-order.usecase";
import type { PurchaseOrderRepository } from "../../domain/repositories/purchase-order.repository.interface";
import {
  executePurchaseOrderRequest,
  purchaseOrderRequest,
} from "./requests/purchase-order.request";

interface OrderRoutes {
  repository: PurchaseOrderRepository;
  execute: ExecutePurchaseOrderUseCase;
}

export function purchaseOrderRoutes({ repository, execute }: OrderRoutes) {
  const validateId = zValidator("param", purchaseOrderRequest, rejectInvalidRequest);
  const validateBody = zValidator("json", executePurchaseOrderRequest, rejectInvalidRequest);
  return new Hono<BrandScopeEnv>()
    .get("/purchase-orders/:id", validateId, async (c) => {
      const data = await repository.get({ brandId: c.var.brand.id, id: c.req.valid("param").id });
      return c.json({ data });
    })
    .post("/purchase-orders/:id/execute", validateId, validateBody, async (c) => {
      const data = await execute.execute({ brandId: c.var.brand.id, id: c.req.valid("param").id });
      return c.json({ data });
    });
}
