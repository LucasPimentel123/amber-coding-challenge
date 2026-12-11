import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  type ErrorComponentProps,
  Outlet,
  useRouter,
} from "@tanstack/react-router";

import { ErrorState } from "@/components/feedback/error-state";
import { NotFound } from "@/components/feedback/not-found";
import { describeError } from "@/lib/api/client";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
  errorComponent: RootError,
});

function RootError({ error }: ErrorComponentProps) {
  const router = useRouter();

  return (
    <ErrorState
      className="flex min-h-svh flex-1 items-center justify-center"
      title="Something went wrong"
      description={describeError(error)}
      onRetry={() => void router.invalidate()}
    />
  );
}
