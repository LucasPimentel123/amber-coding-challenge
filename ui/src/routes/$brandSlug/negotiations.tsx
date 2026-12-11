import { createFileRoute } from "@tanstack/react-router";

import { ComingSoon } from "@/components/feedback/coming-soon";

export const Route = createFileRoute("/$brandSlug/negotiations")({
  component: () => <ComingSoon sectionId="negotiations" />,
});
