import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { SearchX } from "lucide-react";

import { EmptyState } from "@/components/feedback/empty-state";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
});

function RootLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function NotFound() {
  return (
    <div className="flex flex-1 items-center justify-center">
      <EmptyState
        icon={SearchX}
        title="Page not found"
        description="This page doesn’t exist or has moved."
      >
        <Button asChild variant="outline" className="mt-2">
          <Link to="/products">Go to products</Link>
        </Button>
      </EmptyState>
    </div>
  );
}
