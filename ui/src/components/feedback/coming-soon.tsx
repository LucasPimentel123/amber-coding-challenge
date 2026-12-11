import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { getNavSection, type SectionId } from "@/config/navigation";
import { cn } from "@/lib/utils";

interface ComingSoonProps {
  sectionId: SectionId;
}

export function ComingSoon({ sectionId }: ComingSoonProps) {
  const section = getNavSection(sectionId);
  const copy = section.comingSoon;
  if (!copy) {
    throw new Error(`Section "${sectionId}" has no coming-soon copy`);
  }

  return (
    <>
      <PageHeader title={section.label} description={copy.description} />
      <div className="flex flex-1 p-6">
        <div className="flex min-h-[420px] flex-1 items-center justify-center rounded-lg border border-dashed border-zinc-300">
          <EmptyState
            icon={section.icon}
            iconClassName={cn(section.ai && "text-ai")}
            title={copy.heading}
            description={copy.body}
          >
            <Badge variant="muted" className="mt-1.5">
              {copy.milestone}
            </Badge>
          </EmptyState>
        </div>
      </div>
    </>
  );
}
