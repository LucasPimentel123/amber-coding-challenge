import { createFileRoute, redirect } from "@tanstack/react-router";
import { Building2 } from "lucide-react";

import { EmptyState } from "@/components/feedback/empty-state";
import { brandsQueryOptions } from "@/features/brands/brands.queries";
import { pickDefaultBrand } from "@/features/brands/default-brand";
import { readLastBrand } from "@/features/brands/last-brand";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    const brands = await context.queryClient.ensureQueryData(brandsQueryOptions());
    const brand = pickDefaultBrand({ brands, lastBrandSlug: readLastBrand() });
    if (brand) {
      throw redirect({ to: "/$brandSlug/products", params: { brandSlug: brand.slug } });
    }
  },
  component: NoBrands,
});

function NoBrands() {
  return (
    <div className="flex min-h-svh flex-1 items-center justify-center">
      <EmptyState
        icon={Building2}
        title="No brands yet"
        description="There is no brand to show. Seed the catalog and reload the page."
      />
    </div>
  );
}
