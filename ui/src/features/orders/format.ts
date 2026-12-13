const REFERENCE_LENGTH = 8;
const UNIT_PRICE_MAX_DECIMALS = 4;

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** Orders have no sequential number, so the buyer-facing reference is the start of the UUID. */
export function orderReference(orderId: string) {
  return `PO-${orderId.slice(0, REFERENCE_LENGTH).toUpperCase()}`;
}

/** Unit prices keep the precision the supplier quoted, beyond the currency's usual decimals. */
export function formatUnitPrice({ amount, currency }: { amount: string; currency: string }) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: UNIT_PRICE_MAX_DECIMALS,
  }).format(Number(amount));
}

export function formatOrderDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function formatOrderDateTime(value: string) {
  return dateTimeFormat.format(new Date(value));
}
