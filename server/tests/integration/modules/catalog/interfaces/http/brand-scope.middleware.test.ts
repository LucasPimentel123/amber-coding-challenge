import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import ResolveBrandUseCase from "../../../../../../src/modules/catalog/application/use-cases/resolve-brand.usecase";
import DrizzleBrandRepository from "../../../../../../src/modules/catalog/infrastructure/database/brand.repository";
import {
  BRAND_SCOPE_PATH,
  type BrandScopeEnv,
  brandScope,
} from "../../../../../../src/modules/catalog/interfaces/http/brand-scope.middleware";
import app from "../../../../../../src/app";
import { db } from "../../../../../../src/shared/infrastructure/database";
import { handleError } from "../../../../../../src/shared/interfaces/http/error-handler.middleware";
import { createBrand } from "../../../../__factories__/catalog.factories";

const resolveBrand = new ResolveBrandUseCase(new DrizzleBrandRepository(db));

const probeApp = new Hono().onError(handleError).route(
  BRAND_SCOPE_PATH,
  new Hono<BrandScopeEnv>().use(brandScope(resolveBrand)).get("/probe", (c) => c.json(c.var.brand)),
);

describe("brandScope", () => {
  it("exposes the brand of the slug as the active brand", async () => {
    const brand = await createBrand({ slug: "valden", name: "Valden" });

    const response = await probeApp.request("/brands/valden/probe");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: brand.id, slug: "valden", name: "Valden" });
  });

  it("resolves each slug to its own brand", async () => {
    const valden = await createBrand({ slug: "valden" });
    const solenne = await createBrand({ slug: "solenne" });

    const [valdenResponse, solenneResponse] = await Promise.all([
      probeApp.request("/brands/valden/probe"),
      probeApp.request("/brands/solenne/probe"),
    ]);

    expect(await valdenResponse.json()).toMatchObject({ id: valden.id });
    expect(await solenneResponse.json()).toMatchObject({ id: solenne.id });
  });

  it("ignores a brand id sent in the query string", async () => {
    const valden = await createBrand({ slug: "valden" });
    const solenne = await createBrand({ slug: "solenne" });

    const response = await probeApp.request(`/brands/valden/probe?brandId=${solenne.id}`);

    expect(await response.json()).toMatchObject({ id: valden.id });
  });

  it("answers 404 for an unknown brand", async () => {
    await createBrand({ slug: "valden" });

    const response = await probeApp.request("/brands/acme/probe");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "not_found", message: 'Brand "acme" not found' },
    });
  });

  it("guards the brand-scoped routes of the app", async () => {
    const response = await app.request("/api/brands/acme/products");

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "not_found" } });
  });
});
