import { Link, useMatchRoute } from "@tanstack/react-router";

import { Badge } from "@/components/ui/badge";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { navSections } from "@/config/navigation";

export function SidebarNav() {
  const matchRoute = useMatchRoute();

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu aria-label="Main">
          {navSections.map((section) => {
            const isActive = Boolean(matchRoute({ to: section.to, fuzzy: true }));
            return (
              <SidebarMenuItem key={section.id}>
                <SidebarMenuButton
                  asChild
                  isActive={isActive}
                  className="h-9 data-[active=true]:bg-background data-[active=true]:font-semibold data-[active=true]:shadow-[0_0_0_1px_var(--sidebar-border)]"
                >
                  <Link to={section.to}>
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
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
