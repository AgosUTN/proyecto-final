/** Diferencia horaria de Argentina respecto de UTC, en milisegundos. No tiene horario de verano. */
const DIFERENCIA_ARGENTINA = -3 * 60 * 60 * 1000;

/**
 * Día de un instante en la zona de Argentina, como `2026-12-06`. Las fechas sin hora del sistema (vencimientos de
 * cuotas, por ejemplo) se interpretan en esa zona (convenciones, sección 7.1).
 */
export function diaEnArgentina(instante: Date = new Date()): string {
  return new Date(instante.getTime() + DIFERENCIA_ARGENTINA).toISOString().slice(0, 10);
}

/** Suma días a una fecha sin hora: 30 días después de `2026-12-06` es `2027-01-05`. */
export function sumarDias(dia: string, dias: number): string {
  const fecha = new Date(`${dia}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}
