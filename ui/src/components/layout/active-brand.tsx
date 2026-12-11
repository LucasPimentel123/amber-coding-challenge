import { SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";

interface ActiveBrandProps {
  name: string;
}

export function ActiveBrand({ name }: ActiveBrandProps) {
  return (
    <SidebarMenu>
      <SidebarMenuItem className="flex items-center gap-2.5 p-2">
        <span
          aria-hidden
          className="flex size-7 items-center justify-center rounded-md bg-primary text-[13px] font-semibold text-primary-foreground"
        >
          {name.charAt(0)}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{name}</span>
          <span className="text-xs text-muted-foreground">Active brand</span>
        </span>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
