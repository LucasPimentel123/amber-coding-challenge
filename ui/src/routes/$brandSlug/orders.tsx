import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";

import { ComingSoon } from "@/components/feedback/coming-soon";

const ordersSearchSchema = z.object({
  negotiation: z.uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/$brandSlug/orders")({
  validateSearch: ordersSearchSchema,
  component: () => <ComingSoon sectionId="orders" />,
});
