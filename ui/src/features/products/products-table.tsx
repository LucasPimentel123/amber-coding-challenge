import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Product } from "@/features/products/products.queries";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = 8;

const COLUMNS = [
  { id: "product", label: "Product" },
  { id: "color", label: "Color" },
  { id: "size", label: "Size" },
  { id: "parentCode", label: "Parent Code" },
  { id: "code", label: "Code" },
] as const;

function ProductsTableHeader() {
  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        {COLUMNS.map((column) => (
          <TableHead key={column.id} className="h-9 px-4 text-xs font-medium text-muted-foreground">
            {column.label}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

interface ProductsTableProps {
  products: Product[];
  isUpdating: boolean;
}

export function ProductsTable({ products, isUpdating }: ProductsTableProps) {
  return (
    <Table aria-busy={isUpdating} className={cn("transition-opacity", isUpdating && "opacity-60")}>
      <ProductsTableHeader />
      <TableBody>
        {products.map((product) => (
          <TableRow key={product.id}>
            <TableCell className="px-4 py-3">
              {product.name ? (
                <span className="font-medium">{product.name}</span>
              ) : (
                <span className="text-muted-foreground italic">Unnamed product</span>
              )}
            </TableCell>
            <TableCell className="px-4">{product.color}</TableCell>
            <TableCell className="px-4">
              {product.size ?? <span className="text-muted-foreground">—</span>}
            </TableCell>
            <TableCell className="px-4 font-mono text-xs">{product.parentCode}</TableCell>
            <TableCell className="px-4 font-mono text-xs">{product.sku}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function ProductsTableSkeleton() {
  return (
    <Table aria-busy>
      <caption className="sr-only">Loading products</caption>
      <ProductsTableHeader />
      <TableBody>
        {Array.from({ length: SKELETON_ROWS }, (_, row) => (
          <TableRow key={row} className="hover:bg-transparent">
            <TableCell className="px-4 py-3">
              <Skeleton className="h-4 w-48" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-24" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-10" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-16" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-4 w-32" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
