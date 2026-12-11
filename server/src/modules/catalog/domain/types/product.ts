export interface ProductVariant {
  id: string;
  sku: string;
  parentCode: string;
  name: string | null;
  color: string;
  size: string | null;
}
