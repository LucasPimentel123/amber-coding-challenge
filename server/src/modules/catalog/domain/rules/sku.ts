export function splitSku(sku: string): { code: string; size: string | null } {
  const [code, _color, ...size] = sku.split("-");
  return { code, size: size.length > 0 ? size.join("-") : null };
}
