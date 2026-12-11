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

async function createProductsWithCodes(brandId: string, codes: string[]) {
  for (const code of codes) {
    await createProduct(brandId, { code });
  }
}

describe("GET /api/brands", () => {
  it("lists every brand by name, with only its public fields", async () => {
    const valden = await createBrand({ slug: "valden", name: "Valden" });
    const solenne = await createBrand({ slug: "solenne", name: "Solenne" });

    const { status, body } = await getJson("/api/brands");

    expect(status).toBe(200);
    expect(body).toEqual({
      data: [
        { id: solenne.id, slug: "solenne", name: "Solenne" },
        { id: valden.id, slug: "valden", name: "Valden" },
      ],
    });
  });
});

describe("GET /api/brands/:brandSlug/products", () => {
  it("summarizes each product's variants, with sizes in size order", async () => {
    const brand = await createBrand({ slug: "valden" });
    const jacket = await createProduct(brand.id, { code: "OPP029", name: "Relaxed Denim Jacket" });
    for (const [color, size] of [
      ["Obsidian", "L"],
      ["Obsidian", "S"],
      ["Basalt Grey", "XS"],
      ["Basalt Grey", "L"],
    ]) {
      await createVariant(brand.id, jacket.id, { sku: `OPP029-${color}-${size}`, color, size });
    }

    const { status, body } = await getJson("/api/brands/valden/products");

    expect(status).toBe(200);
    expect(body.data).toEqual([
      {
        id: jacket.id,
        code: "OPP029",
        name: "Relaxed Denim Jacket",
        variantCount: 4,
        colors: ["Basalt Grey", "Obsidian"],
        sizes: ["XS", "S", "L"],
      },
    ]);
  });

  it("summarizes a product without sizes or variants with empty lists", async () => {
    const brand = await createBrand({ slug: "valden" });
    const cap = await createProduct(brand.id, { code: "OJI001" });
    await createVariant(brand.id, cap.id, { sku: "OJI001-OBS", color: "Obsidian", size: null });
    await createProduct(brand.id, { code: "OJI002" });

    const { body } = await getJson("/api/brands/valden/products");

    expect(body.data).toMatchObject([
      { code: "OJI001", variantCount: 1, colors: ["Obsidian"], sizes: [] },
      { code: "OJI002", variantCount: 0, colors: [], sizes: [] },
    ]);
  });

  it("pages through the products in code order", async () => {
    const brand = await createBrand({ slug: "valden" });
    await createProductsWithCodes(brand.id, ["C3", "A1", "E5", "B2", "D4"]);

    const { body } = await getJson("/api/brands/valden/products?page=2&pageSize=2");

    expect(body.data.map((product: { code: string }) => product.code)).toEqual(["C3", "D4"]);
    expect(body.pagination).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
  });

  it("answers an empty page past the last one, with the catalog total", async () => {
    const brand = await createBrand({ slug: "valden" });
    await createProductsWithCodes(brand.id, ["A1", "B2"]);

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

  it("never lists or counts another brand's products, even with the same code", async () => {
    const valden = await createBrand({ slug: "valden" });
    const solenne = await createBrand({ slug: "solenne" });
    const valdenJacket = await createProduct(valden.id, { code: "OPP029" });
    const solenneJacket = await createProduct(solenne.id, { code: "OPP029" });
    await createVariant(valden.id, valdenJacket.id, { color: "Obsidian" });
    await createVariant(solenne.id, solenneJacket.id, { color: "Copper" });
    await createProductsWithCodes(solenne.id, ["BR001", "BR002"]);

    const { body } = await getJson("/api/brands/valden/products");

    expect(body.data).toMatchObject([
      { id: valdenJacket.id, code: "OPP029", variantCount: 1, colors: ["Obsidian"] },
    ]);
    expect(body.pagination.total).toBe(1);
  });

  it("rejects an invalid page", async () => {
    await createBrand({ slug: "valden" });

    const { status, body } = await getJson("/api/brands/valden/products?page=0");

    expect(status).toBe(400);
    expect(body.error.code).toBe("invalid_request");
  });
});
