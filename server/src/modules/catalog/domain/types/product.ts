export interface ProductSummary {
  id: string;
  code: string;
  name: string | null;
  variantCount: number;
  colors: string[];
  sizes: string[];
}
