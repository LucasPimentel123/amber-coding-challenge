import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { rejectInvalidRequest } from "../../../../shared/interfaces/http/validation";
import type ListBrandsUseCase from "../../application/use-cases/list-brands.usecase";
import type ListProductsUseCase from "../../application/use-cases/list-products.usecase";
import type { BrandScopeEnv } from "./brand-scope.middleware";
import { listProductsRequest } from "./requests/list-products.request";

export function catalogRoutes(useCases: { listBrands: ListBrandsUseCase }) {
  return new Hono().get("/brands", async (c) =>
    c.json({ data: await useCases.listBrands.execute() }),
  );
}

export function catalogBrandRoutes(useCases: { listProducts: ListProductsUseCase }) {
  return new Hono<BrandScopeEnv>().get(
    "/products",
    zValidator("query", listProductsRequest, rejectInvalidRequest),
    async (c) => {
      const result = await useCases.listProducts.execute({
        brandId: c.var.brand.id,
        ...c.req.valid("query"),
      });
      return c.json({ data: result.items, pagination: result.pagination });
    },
  );
}
