const DEFAULT_FRACTION_DIGITS = 2;

export function currencyFractionDigits({ currency }: { currency: string | null }): number {
  if (!currency) return DEFAULT_FRACTION_DIGITS;
  return (
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? DEFAULT_FRACTION_DIGITS
  );
}
