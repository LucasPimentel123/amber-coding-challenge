import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";

import { brandsQueryOptions } from "@/features/brands/brands.queries";

export function useActiveBrand() {
  const { brandSlug } = useParams({ from: "/$brandSlug" });
  const brands = useQuery(brandsQueryOptions());
  const brand = brands.data?.find((candidate) => candidate.slug === brandSlug);
  return { brandSlug, brand, brands };
}
