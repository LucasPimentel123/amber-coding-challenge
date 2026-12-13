import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { rejectInvalidRequest } from "../../../../shared/interfaces/http/validation";
import type { BrandScopeEnv } from "../../../catalog/interfaces/http/brand-scope.middleware";
import type IssuePurchaseOrderUseCase from "../../application/use-cases/issue-purchase-order.usecase";
import { issuePurchaseOrderRequest } from "./requests/issue-purchase-order.request";

export function purchaseOrderRoutes({ issue }: { issue: IssuePurchaseOrderUseCase }) {
  const validate = zValidator("json", issuePurchaseOrderRequest, rejectInvalidRequest);
  return new Hono<BrandScopeEnv>().post("/purchase-orders", validate, async (c) => {
    const { order, created } = await issue.execute({
      brandId: c.var.brand.id,
      ...c.req.valid("json"),
    });
    return c.json({ data: order }, created ? 201 : 200);
  });
}
