import { Link } from "@tanstack/react-router";
import { SearchX } from "lucide-react";

import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";

export function NotFound() {
  return (
    <div className="flex min-h-svh flex-1 items-center justify-center">
      <EmptyState
        icon={SearchX}
        title="Page not found"
        description="This page doesn’t exist or has moved."
      >
        <Button asChild variant="outline" className="mt-2">
          <Link to="/">Go to products</Link>
        </Button>
      </EmptyState>
    </div>
  );
}
