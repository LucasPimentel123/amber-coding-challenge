import { createMiddleware } from "hono/factory";
import type ResolveBrandUseCase from "../../application/use-cases/resolve-brand.usecase";
import type { Brand } from "../../domain/types/brand";

export const BRAND_SLUG_PARAM = "brandSlug";
export const BRAND_SCOPE_PATH = `/brands/:${BRAND_SLUG_PARAM}` as const;

export type BrandScopeEnv = { Variables: { brand: Brand } };

export function brandScope(resolveBrand: ResolveBrandUseCase) {
  return createMiddleware<BrandScopeEnv, typeof BRAND_SCOPE_PATH>(async (c, next) => {
    c.set("brand", await resolveBrand.execute({ slug: c.req.param(BRAND_SLUG_PARAM) }));
    await next();
  });
}
