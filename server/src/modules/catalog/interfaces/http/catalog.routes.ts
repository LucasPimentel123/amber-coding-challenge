import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { rejectInvalidRequest } from "../../../../shared/interfaces/http/validation";
import type ListBrandsUseCase from "../../application/use-cases/list-brands.usecase";
import type ListProductsUseCase from "../../application/use-cases/list-products.usecase";
import type { BrandScopeEnv } from "./brand-scope.middleware";
import { listProductsRequest } from "./requests/list-products.request";

export function catalogRoutes({ listBrands }: { listBrands: ListBrandsUseCase }) {
  return new Hono().get("/brands", async (c) => {
    const brands = await listBrands.execute();
    return c.json({ data: brands });
  });
}

export function catalogBrandRoutes({ listProducts }: { listProducts: ListProductsUseCase }) {
  const validateQuery = zValidator("query", listProductsRequest, rejectInvalidRequest);

  return new Hono<BrandScopeEnv>().get("/products", validateQuery, async (c) => {
    const { items, pagination } = await listProducts.execute({
      brandId: c.var.brand.id,
      ...c.req.valid("query"),
    });
    return c.json({ data: items, pagination });
  });
}
