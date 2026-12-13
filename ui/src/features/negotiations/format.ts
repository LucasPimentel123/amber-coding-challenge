import type { Supplier } from "@/features/negotiations/negotiations.queries";

const unitsFormat = new Intl.NumberFormat("en-US");
const confirmedAtFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function formatMoney({ amount, currency }: { amount: string; currency: string }) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(amount));
}

export function formatUnits(units: number) {
  return unitsFormat.format(units);
}

export function formatDelta(percent: number) {
  const rounded = Math.abs(percent).toFixed(1);
  if (Number(rounded) === 0) return "0.0%";
  return `${percent > 0 ? "+" : "−"}${rounded}%`;
}

export function formatConfirmedAt(value: string) {
  return confirmedAtFormat.format(new Date(value));
}

export function supplierName(supplier: Supplier) {
  return `Supplier ${supplier}`;
}
