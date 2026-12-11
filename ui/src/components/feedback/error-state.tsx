import { TriangleAlert } from "lucide-react";

import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";

interface ErrorStateProps {
  title: string;
  description: string;
  onRetry: () => void;
  className?: string;
}

export function ErrorState({ title, description, onRetry, className }: ErrorStateProps) {
  return (
    <div role="alert" className={className}>
      <EmptyState
        icon={TriangleAlert}
        iconClassName="text-destructive"
        title={title}
        description={description}
      >
        <Button variant="outline" className="mt-2" onClick={onRetry}>
          Try again
        </Button>
      </EmptyState>
    </div>
  );
}
