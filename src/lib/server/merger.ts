export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Deep merge overlay into base, mutating base.
 * Objects merge recursively; arrays and primitives are replaced; null overrides.
 */
export function deepMerge(base: Record<string, unknown>, overlay: Record<string, unknown>): Record<string, unknown> {
  for (const [key, overlayValue] of Object.entries(overlay)) {
    const baseValue = base[key];
    if (isPlainObject(baseValue) && isPlainObject(overlayValue)) {
      deepMerge(baseValue, overlayValue);
    } else {
      base[key] = overlayValue;
    }
  }
  return base;
}
