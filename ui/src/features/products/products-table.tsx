import { Badge } from "@/components/ui/badge";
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

const MAX_VISIBLE_VALUES = 4;
const SKELETON_ROWS = 8;

const COLUMNS = [
  { id: "product", label: "Product" },
  { id: "colors", label: "Colors" },
  { id: "sizes", label: "Sizes" },
  { id: "variants", label: "Variants", className: "text-right" },
] as const;

function ProductsTableHeader() {
  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        {COLUMNS.map((column) => (
          <TableHead
            key={column.id}
            className={cn(
              "h-9 px-4 text-xs font-medium text-muted-foreground",
              "className" in column && column.className,
            )}
          >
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
              <div className="flex flex-col">
                {product.name ? (
                  <span className="font-medium">{product.name}</span>
                ) : (
                  <span className="text-muted-foreground italic">Unnamed product</span>
                )}
                <span className="font-mono text-xs text-muted-foreground">{product.code}</span>
              </div>
            </TableCell>
            <TableCell className="px-4">
              <ValueList values={product.colors} />
            </TableCell>
            <TableCell className="px-4">
              <ValueList values={product.sizes} />
            </TableCell>
            <TableCell className="px-4 text-right tabular-nums">{product.variantCount}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ValueList({ values }: { values: string[] }) {
  if (values.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  const visible = values.slice(0, MAX_VISIBLE_VALUES);
  const hidden = values.length - visible.length;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {visible.map((value) => (
        <Badge key={value} variant="outline" className="font-normal">
          {value}
        </Badge>
      ))}
      {hidden > 0 ? <span className="text-xs text-muted-foreground">+{hidden} more</span> : null}
    </div>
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
              <Skeleton className="mb-1.5 h-4 w-48" />
              <Skeleton className="h-3 w-16" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-5 w-32" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="h-5 w-24" />
            </TableCell>
            <TableCell className="px-4">
              <Skeleton className="ml-auto h-4 w-6" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
