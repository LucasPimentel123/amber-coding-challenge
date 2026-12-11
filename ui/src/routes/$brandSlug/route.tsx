import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Fragment, useEffect } from "react";

import { NotFound } from "@/components/feedback/not-found";
import { AppShell } from "@/components/layout/app-shell";
import { rememberBrand } from "@/features/brands/last-brand";
import { useActiveBrand } from "@/features/brands/use-active-brand";

export const Route = createFileRoute("/$brandSlug")({
  component: BrandLayout,
});

function BrandLayout() {
  const { brandSlug, brand, brands } = useActiveBrand();
  const isUnknownBrand = brands.isSuccess && !brand;

  useEffect(() => {
    if (brand) {
      rememberBrand(brand.slug);
    }
  }, [brand]);

  if (isUnknownBrand) {
    return <NotFound />;
  }

  // Keyed by brand so that no local state of a page carries over to another brand.
  return (
    <AppShell>
      <Fragment key={brandSlug}>
        <Outlet />
      </Fragment>
    </AppShell>
  );
}
