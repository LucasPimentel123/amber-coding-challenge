import { describe, expect, it } from "vitest";
import {
  createBrand,
  createProduct,
  createVariant,
} from "../../../../__factories__/catalog.factories";

describe("catalog schema tenancy", () => {
  it("accepts a variant of a product from the same brand", async () => {
    const brand = await createBrand();
    const product = await createProduct(brand.id);

    const variant = await createVariant(brand.id, product.id);

    expect(variant).toMatchObject({ brandId: brand.id, productId: product.id });
  });

  it("rejects a variant that points at another brand's product", async () => {
    const valden = await createBrand();
    const solenne = await createBrand();
    const valdenProduct = await createProduct(valden.id);

    await expect(createVariant(solenne.id, valdenProduct.id)).rejects.toMatchObject({
      cause: { constraint_name: "product_variants_product_fk" },
    });
  });

  it("allows the same SKU in two brands", async () => {
    const valden = await createBrand();
    const solenne = await createBrand();
    const valdenProduct = await createProduct(valden.id);
    const solenneProduct = await createProduct(solenne.id);

    await createVariant(valden.id, valdenProduct.id, { sku: "OPP029-ICB-36-26" });

    await expect(
      createVariant(solenne.id, solenneProduct.id, { sku: "OPP029-ICB-36-26" }),
    ).resolves.toMatchObject({ brandId: solenne.id });
  });
});
