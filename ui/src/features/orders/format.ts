const REFERENCE_LENGTH = 8;

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** Orders have no sequential number, so the buyer-facing reference is the start of the UUID. */
export function orderReference(orderId: string) {
  return `PO-${orderId.slice(0, REFERENCE_LENGTH).toUpperCase()}`;
}

export function formatOrderDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function formatOrderDateTime(value: string) {
  return dateTimeFormat.format(new Date(value));
}
