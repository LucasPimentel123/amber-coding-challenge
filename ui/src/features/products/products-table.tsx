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

const SWATCHES = new Map([
  ["Basalt Grey", "#74767c"],
  ["Blue", "#4a7cc4"],
  ["Brass", "#b59851"],
  ["Bronze", "#a87142"],
  ["Brown", "#805442"],
  ["Copper", "#bf704b"],
  ["Driftwood", "#c4aa8b"],
  ["Ember Orange", "#f5833d"],
  ["Frost Navy", "#334b71"],
  ["Glacier White", "#f5f6f7"],
  ["Gold", "#e4b842"],
  ["Gray", "#94979d"],
  ["Green", "#459766"],
  ["Icefall Blue", "#91c4ec"],
  ["Larch Green", "#67856c"],
  ["Obsidian", "#31333d"],
  ["Pink", "#f49ebd"],
  ["Purple", "#9061bc"],
  ["Red", "#dc3f40"],
  ["Silver", "#c5c8cd"],
  ["Slate", "#8491a4"],
  ["Summit Red", "#d4504e"],
  ["Yellow", "#f6d447"],
]);

function ProductColor({ color }: { color: string }) {
  const swatch = SWATCHES.get(color);
  return (
    <span className="flex items-center gap-2.5">
      {swatch && (
        <span
          aria-hidden
          className="size-3.5 shrink-0 rounded-full inset-ring inset-ring-[#12131e20]"
          style={{ backgroundColor: swatch }}
        />
      )}
      {color}
    </span>
  );
}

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
            <TableCell className="px-4">
              <ProductColor color={product.color} />
            </TableCell>
            <TableCell className="px-4">
              {product.size === null ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <span className="inline-block min-w-8 rounded-md bg-[#f4f5f7] px-[7px] py-0.5 text-center text-xs leading-[18px] font-[540] text-[#494c56] tabular-nums inset-ring inset-ring-[#18192608]">
                  {product.size}
                </span>
              )}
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
