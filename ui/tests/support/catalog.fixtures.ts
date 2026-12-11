import type { Brand } from "@/features/brands/brands.queries";
import {
  type Product,
  type ProductsPage,
  PRODUCTS_PAGE_SIZE,
} from "@/features/products/products.queries";

export const valden: Brand = { id: "brand-valden", slug: "valden", name: "Valden" };
export const solenne: Brand = { id: "brand-solenne", slug: "solenne", name: "Solenne" };

export function aProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "variant-opp029-obs-36-26",
    sku: "OPP029-OBS-36-26",
    parentCode: "OPP029",
    name: "Relaxed Denim Jacket",
    color: "Obsidian",
    size: "36-26",
    ...overrides,
  };
}

interface ProductsPageInput {
  products: Product[];
  pagination?: Partial<ProductsPage["pagination"]>;
}

export function aProductsPage({ products, pagination = {} }: ProductsPageInput): ProductsPage {
  const total = pagination.total ?? products.length;
  const pageSize = pagination.pageSize ?? PRODUCTS_PAGE_SIZE;
  return {
    data: products,
    pagination: {
      page: 1,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
      ...pagination,
    },
  };
}
