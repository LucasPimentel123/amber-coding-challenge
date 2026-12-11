import ListBrandsUseCase from "./application/use-cases/list-brands.usecase";
import ListProductsUseCase from "./application/use-cases/list-products.usecase";
import ResolveBrandUseCase from "./application/use-cases/resolve-brand.usecase";
import { brandScope } from "./interfaces/http/brand-scope.middleware";
import { catalogBrandRoutes, catalogRoutes } from "./interfaces/http/catalog.routes";

export function createCatalogModule() {
  const listBrands = new ListBrandsUseCase();
  const resolveBrand = new ResolveBrandUseCase();
  const listProducts = new ListProductsUseCase();

  return {
    brandScope: brandScope(resolveBrand),
    routes: catalogRoutes({ listBrands }),
    brandRoutes: catalogBrandRoutes({ listProducts }),
  };
}
