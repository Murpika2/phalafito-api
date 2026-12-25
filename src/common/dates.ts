// Colombia no tiene horario de verano: siempre UTC-5
const BOGOTA_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Inicio del día (00:00 hora Colombia) de la fecha dada, en UTC. */
export function startOfDayBogota(date = new Date()): Date {
  const local = new Date(date.getTime() - BOGOTA_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + BOGOTA_OFFSET_MS);
}

/** Inicio del mes (día 1, 00:00 hora Colombia) de la fecha dada, en UTC. */
export function startOfMonthBogota(date = new Date()): Date {
  const local = new Date(date.getTime() - BOGOTA_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + BOGOTA_OFFSET_MS);
}

/** Convierte 'YYYY-MM-DD' (fecha en Colombia) al instante UTC de las 00:00 de ese día. */
export function parseDayBogota(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + BOGOTA_OFFSET_MS);
}

/** 'YYYY-MM-DD' del día en Colombia para un instante dado. */
export function dayKeyBogota(date: Date): string {
  return new Date(date.getTime() - BOGOTA_OFFSET_MS).toISOString().slice(0, 10);
}

export const DAY_MS = 24 * 60 * 60 * 1000;
