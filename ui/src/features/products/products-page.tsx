import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import { TablePagination } from "@/components/data-table/table-pagination";
import { TableSection } from "@/components/data-table/table-section";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { getNavSection } from "@/config/navigation";
import { useActiveBrand } from "@/features/brands/use-active-brand";
import { ProductsTable, ProductsTableSkeleton } from "@/features/products/products-table";
import {
  type ProductsPage as ProductsPageData,
  productsQueryOptions,
} from "@/features/products/products.queries";
import { describeError } from "@/lib/api/client";

const route = getRouteApi("/$brandSlug/products");
const section = getNavSection("products");

export function ProductsPage() {
  const { brandSlug, brand } = useActiveBrand();
  const params = route.useSearch();
  const navigate = route.useNavigate();
  const products = useQuery(productsQueryOptions({ brandSlug, params }));

  function setPage(page: number) {
    void navigate({ search: (previous) => ({ ...previous, page }) });
  }

  return (
    <div className="flex h-dvh flex-col">
      <PageHeader
        title={section.label}
        description={brand ? `Styles and variants in ${brand.name}’s catalog` : undefined}
      />
      <TableSection label="Products">
        <ProductsResults products={products} onPageChange={setPage} />
      </TableSection>
    </div>
  );
}

interface ProductsResultsProps {
  products: UseQueryResult<ProductsPageData>;
  onPageChange: (page: number) => void;
}

function ProductsResults({ products, onPageChange }: ProductsResultsProps) {
  if (products.isPending) {
    return <ProductsTableSkeleton />;
  }

  if (products.isError) {
    return (
      <ErrorState
        title="Couldn’t load products"
        description={describeError(products.error)}
        onRetry={() => void products.refetch()}
      />
    );
  }

  const { data, pagination } = products.data;

  if (pagination.total === 0) {
    return (
      <EmptyState
        icon={section.icon}
        title="No products yet"
        description="This brand’s catalog has no products."
      />
    );
  }

  if (data.length === 0) {
    return (
      <EmptyState
        icon={section.icon}
        title="This page is empty"
        description={`The catalog only goes up to page ${pagination.totalPages}.`}
      >
        <Button variant="outline" className="mt-2" onClick={() => onPageChange(1)}>
          Go to the first page
        </Button>
      </EmptyState>
    );
  }

  return (
    <>
      <ProductsTable
        key={pagination.page}
        products={data}
        isUpdating={products.isPlaceholderData}
      />
      <TablePagination
        pagination={pagination}
        itemLabel="variants"
        disabled={products.isPlaceholderData}
        onPageChange={onPageChange}
      />
    </>
  );
}
