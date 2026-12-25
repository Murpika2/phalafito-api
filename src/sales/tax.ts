/**
 * Tarifas de IVA que se pueden escoger en cada producto (en %).
 * Para agregar otra (por ejemplo 5), solo añádela a esta lista
 * y a TAX_RATES en la web (src/lib/api.ts).
 */
export const TAX_RATES = [19, 0] as const;
export const DEFAULT_TAX_RATE = 19;
export const IVA_RATE = DEFAULT_TAX_RATE / 100;

/** Precio final (con IVA) a partir del precio neto y la tarifa en % */
export const withTax = (net: number, ratePct: number) => Math.round(net * (1 + ratePct / 100));
/** Precio neto a partir del precio final y la tarifa en % */
export const netOf = (final: number, ratePct: number) => Math.round((final / (1 + ratePct / 100)) * 100) / 100;
