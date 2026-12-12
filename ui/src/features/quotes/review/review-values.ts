export function checkQuantity(value: string) {
  return /^[1-9]\d{0,8}$/.test(value) ? undefined : "Use a whole number above zero";
}

export function checkUnitPrice(value: string) {
  return /^\d{1,12}(?:\.\d{1,4})?$/.test(value) && Number(value) > 0
    ? undefined
    : "Use a price above zero, up to 4 decimals";
}

export function checkDiscount(value: string) {
  return /^\d{1,2}(?:\.\d{1,4})?$/.test(value)
    ? undefined
    : "Use a discount from 0 to below 100%, up to 4 decimals";
}
