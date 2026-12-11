import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { getNavSection } from "@/config/navigation";

export function ProductsPage() {
  const section = getNavSection("products");

  return (
    <>
      <PageHeader title={section.label} />
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={section.icon}
          title="The catalog will appear here"
          description="The active brand’s SKUs and products will be listed on this page."
        />
      </div>
    </>
  );
}
