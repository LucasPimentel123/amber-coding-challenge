const STORAGE_KEY = "amber.lastBrand";

// Storage access throws when site data is blocked; the last brand is only a convenience.
export function readLastBrand(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberBrand(brandSlug: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, brandSlug);
  } catch {
    // Same as above: the brand stays in the URL either way.
  }
}
