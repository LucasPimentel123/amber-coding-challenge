import { describe, expect, it } from "vitest";
import app from "../../../../../../src/app";
import {
  createBrand,
  createProduct,
  createVariant,
} from "../../../../__factories__/catalog.factories";

async function getJson(path: string) {
  const response = await app.request(path);
  return { status: response.status, body: await response.json() };
}

async function createProductWithSkus(
  brandId: string,
  product: { code: string; name?: string | null },
  skus: string[],
) {
  const { id: productId } = await createProduct(brandId, product);
  const variants = [];
  for (const sku of skus) {
    variants.push(await createVariant(brandId, productId, { sku }));
  }
  return variants;
}

function skus(body: { data: { sku: string }[] }) {
  return body.data.map((variant) => variant.sku);
}

describe("GET /api/brands", () => {
  it("lists every brand by name in descending order, with only its public fields", async () => {
    const valden = await createBrand({ slug: "valden", name: "Valden" });
    const solenne = await createBrand({ slug: "solenne", name: "Solenne" });

    const { status, body } = await getJson("/api/brands");

    expect(status).toBe(200);
    expect(body).toEqual({
      data: [
        { id: valden.id, slug: "valden", name: "Valden" },
        { id: solenne.id, slug: "solenne", name: "Solenne" },
      ],
    });
  });
});

describe("GET /api/brands/:brandSlug/products", () => {
  it("lists each variant with its product name and parent code", async () => {
    const brand = await createBrand({ slug: "valden" });
    const jacket = await createProduct(brand.id, { code: "OPP029", name: "Relaxed Denim Jacket" });
    const variant = await createVariant(brand.id, jacket.id, {
      sku: "OPP029-OBS-36-26",
      color: "Obsidian",
      size: "36-26",
    });

    const { status, body } = await getJson("/api/brands/valden/products");

    expect(status).toBe(200);
    expect(body.data).toEqual([
      {
        id: variant.id,
        sku: "OPP029-OBS-36-26",
        parentCode: "OPP029",
        name: "Relaxed Denim Jacket",
        color: "Obsidian",
        size: "36-26",
      },
    ]);
  });

  it("orders by product name, keeping each product's variants together in SKU order", async () => {
    const brand = await createBrand({ slug: "valden" });
    await createProductWithSkus(brand.id, { code: "ZZ1", name: "Bath Rug" }, ["ZZ1-B", "ZZ1-A"]);
    await createProductWithSkus(brand.id, { code: "AA1", name: null }, ["AA1-A"]);
    await createProductWithSkus(brand.id, { code: "MM1", name: "Anchor Robe" }, ["MM1-A"]);

    const { body } = await getJson("/api/brands/valden/products");

    expect(skus(body)).toEqual(["MM1-A", "ZZ1-A", "ZZ1-B", "AA1-A"]);
  });

  it("pages through the variants", async () => {
    const brand = await createBrand({ slug: "valden" });
    await createProductWithSkus(brand.id, { code: "P1", name: "Robe" }, ["P1-1", "P1-2", "P1-3"]);
    await createProductWithSkus(brand.id, { code: "P2", name: "Rug" }, ["P2-1", "P2-2"]);

    const { body } = await getJson("/api/brands/valden/products?page=2&pageSize=2");

    expect(skus(body)).toEqual(["P1-3", "P2-1"]);
    expect(body.pagination).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
  });

  it("answers an empty page past the last one, with the catalog total", async () => {
    const brand = await createBrand({ slug: "valden" });
    await createProductWithSkus(brand.id, { code: "P1", name: "Robe" }, ["P1-1", "P1-2"]);

    const { status, body } = await getJson("/api/brands/valden/products?page=3&pageSize=2");

    expect(status).toBe(200);
    expect(body).toEqual({ data: [], pagination: { page: 3, pageSize: 2, total: 2, totalPages: 1 } });
  });

  it("answers an empty catalog with no pages", async () => {
    await createBrand({ slug: "valden" });

    const { body } = await getJson("/api/brands/valden/products");

    expect(body).toEqual({
      data: [],
      pagination: { page: 1, pageSize: 25, total: 0, totalPages: 0 },
    });
  });

  it("never lists or counts another brand's variants, even with the same SKU", async () => {
    const valden = await createBrand({ slug: "valden" });
    const solenne = await createBrand({ slug: "solenne" });
    const [valdenVariant] = await createProductWithSkus(valden.id, { code: "OPP029" }, ["OPP029-A"]);
    await createProductWithSkus(solenne.id, { code: "OPP029" }, ["OPP029-A", "OPP029-B"]);

    const { body } = await getJson("/api/brands/valden/products");

    expect(body.data).toMatchObject([{ id: valdenVariant.id, sku: "OPP029-A" }]);
    expect(body.pagination.total).toBe(1);
  });

  it("searches the brand's variants by SKU or product name, counting only the matches", async () => {
    const valden = await createBrand({ slug: "valden" });
    const solenne = await createBrand({ slug: "solenne" });
    await createProductWithSkus(valden.id, { code: "OPP027", name: "Wide-leg trouser" }, [
      "OPP027-FNV-28",
      "OPP027-FNV-30",
    ]);
    await createProductWithSkus(valden.id, { code: "EKA03", name: "Linen trouser" }, ["EKA03-M"]);
    await createProductWithSkus(valden.id, { code: "MB013", name: "100% wool coat" }, ["MB013-S"]);
    await createProductWithSkus(solenne.id, { code: "OPP027", name: "Trouser" }, ["OPP027-FNV-29"]);

    const bySku = await getJson("/api/brands/valden/products?search=opp027-fnv");
    const byName = await getJson("/api/brands/valden/products?search=TROUSER&pageSize=1");
    const literal = await getJson("/api/brands/valden/products?search=0%25");

    expect(skus(bySku.body)).toEqual(["OPP027-FNV-28", "OPP027-FNV-30"]);
    expect(bySku.body.pagination.total).toBe(2);
    expect(skus(byName.body)).toEqual(["EKA03-M"]);
    expect(byName.body.pagination.total).toBe(3);
    expect(skus(literal.body)).toEqual(["MB013-S"]);
  });

  it("rejects an invalid page", async () => {
    await createBrand({ slug: "valden" });

    const { status, body } = await getJson("/api/brands/valden/products?page=0");

    expect(status).toBe(400);
    expect(body.error.code).toBe("invalid_request");
  });
});
