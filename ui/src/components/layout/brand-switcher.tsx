import { useNavigate } from "@tanstack/react-router";
import { ChevronsUpDown } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { getNavSection, useActiveSection } from "@/config/navigation";
import { useActiveBrand } from "@/features/brands/use-active-brand";

export function BrandSwitcher() {
  const { brandSlug, brand, brands } = useActiveBrand();
  const activeSection = useActiveSection() ?? getNavSection("products");
  const navigate = useNavigate();

  function switchBrand(nextBrandSlug: string) {
    if (nextBrandSlug !== brandSlug) {
      void navigate({ to: activeSection.to, params: { brandSlug: nextBrandSlug } });
    }
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" aria-label="Switch brand">
              {brands.isPending ? (
                <Skeleton className="size-7" />
              ) : (
                <BrandMark name={brand?.name ?? brandSlug} />
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold">{brand?.name ?? brandSlug}</span>
                <span className="text-xs text-muted-foreground">Active brand</span>
              </span>
              <ChevronsUpDown aria-hidden className="text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Brands</DropdownMenuLabel>
            {brands.isPending ? (
              <DropdownMenuItem disabled>Loading brands…</DropdownMenuItem>
            ) : null}
            {brands.isError ? (
              <DropdownMenuItem onSelect={() => void brands.refetch()}>
                Couldn’t load brands. Try again
              </DropdownMenuItem>
            ) : null}
            {brands.data ? (
              <DropdownMenuRadioGroup value={brandSlug} onValueChange={switchBrand}>
                {brands.data.map((option) => (
                  <DropdownMenuRadioItem key={option.id} value={option.slug}>
                    {option.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function BrandMark({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-[13px] font-semibold text-primary-foreground"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
