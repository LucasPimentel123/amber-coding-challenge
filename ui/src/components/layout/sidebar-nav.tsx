import { Link } from "@tanstack/react-router";

import { Badge } from "@/components/ui/badge";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { navSections, useActiveSection } from "@/config/navigation";
import { useActiveBrand } from "@/features/brands/use-active-brand";

export function SidebarNav() {
  const activeSection = useActiveSection();
  const { brandSlug } = useActiveBrand();

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu aria-label="Main">
          {navSections.map((section) => (
            <SidebarMenuItem key={section.id}>
              <SidebarMenuButton
                asChild
                isActive={section.id === activeSection?.id}
                className="h-9 data-[active=true]:bg-background data-[active=true]:font-semibold data-[active=true]:shadow-[0_0_0_1px_var(--sidebar-border)]"
              >
                <Link to={section.to} params={{ brandSlug }}>
                  <section.icon aria-hidden />
                  <span className="flex-1">{section.label}</span>
                  {section.comingSoon ? (
                    <Badge variant="muted" className="px-1.5 text-[11px]">
                      Soon
                    </Badge>
                  ) : null}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
