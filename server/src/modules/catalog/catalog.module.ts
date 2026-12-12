import { db } from "../../shared/infrastructure/database";
import BrandScopedDatabase from "../../shared/infrastructure/database/brand-scoped-database";
import ListBrandsUseCase from "./application/use-cases/list-brands.usecase";
import ListProductsUseCase from "./application/use-cases/list-products.usecase";
import ResolveBrandUseCase from "./application/use-cases/resolve-brand.usecase";
import DrizzleBrandRepository from "./infrastructure/database/brand.repository";
import DrizzleProductRepository from "./infrastructure/database/product.repository";
import { brandScope } from "./interfaces/http/brand-scope.middleware";
import { catalogBrandRoutes, catalogRoutes } from "./interfaces/http/catalog.routes";

export function createCatalogModule() {
  const brandRepository = new DrizzleBrandRepository(db);
  const productRepository = new DrizzleProductRepository(new BrandScopedDatabase(db));

  const listBrands = new ListBrandsUseCase(brandRepository);
  const resolveBrand = new ResolveBrandUseCase(brandRepository);
  const listProducts = new ListProductsUseCase(productRepository);

  return {
    listBrands,
    brandScope: brandScope(resolveBrand),
    routes: catalogRoutes({ listBrands }),
    brandRoutes: catalogBrandRoutes({ listProducts }),
  };
}
