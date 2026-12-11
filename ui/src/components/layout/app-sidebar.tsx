import { ActiveBrand } from "@/components/layout/active-brand";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { UserCard } from "@/components/layout/user-card";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader } from "@/components/ui/sidebar";

const ACTIVE_BRAND_NAME = "Valden";

export function AppSidebar() {
  return (
    <Sidebar>
      <SidebarHeader>
        <ActiveBrand name={ACTIVE_BRAND_NAME} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarNav />
      </SidebarContent>
      <SidebarFooter>
        <UserCard />
      </SidebarFooter>
    </Sidebar>
  );
}
