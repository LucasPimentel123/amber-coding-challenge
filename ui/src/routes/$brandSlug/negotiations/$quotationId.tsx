import { createFileRoute } from "@tanstack/react-router";

import { workspaceQueryOptions } from "@/features/negotiations/negotiations.queries";
import { NegotiationWorkspace } from "@/features/negotiations/workspace/negotiation-workspace";

export const Route = createFileRoute("/$brandSlug/negotiations/$quotationId")({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(workspaceQueryOptions(params));
  },
  component: NegotiationWorkspace,
});
