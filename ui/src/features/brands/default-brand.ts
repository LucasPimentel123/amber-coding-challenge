import type { Brand } from "@/features/brands/brands.queries";

interface PickDefaultBrandInput {
  brands: Brand[];
  lastBrandSlug: string | null;
}

export function pickDefaultBrand({
  brands,
  lastBrandSlug,
}: PickDefaultBrandInput): Brand | undefined {
  return brands.find((brand) => brand.slug === lastBrandSlug) ?? brands[0];
}
