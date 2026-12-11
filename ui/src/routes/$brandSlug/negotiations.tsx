import { createFileRoute } from "@tanstack/react-router";

import { ComingSoon } from "@/components/feedback/coming-soon";

export const Route = createFileRoute("/negotiations")({
  component: () => <ComingSoon sectionId="negotiations" />,
});
