const amountFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const quantityFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const quotedOnFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const uploadedFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function formatAmount(value: string, currency?: string | null) {
  const amount = amountFormat.format(Number(value));
  return currency ? `${currency} ${amount}` : amount;
}

export function formatQuantity(value: string) {
  return quantityFormat.format(Number(value));
}

export function formatPercent(value: string) {
  return `${quantityFormat.format(Number(value))}%`;
}

export function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function formatQuotedOn(value: string) {
  return quotedOnFormat.format(new Date(`${value}T00:00:00Z`));
}

export function formatUploaded(value: string) {
  return uploadedFormat.format(new Date(value));
}
