import { FechaPipe } from '@core/formatters/fecha.pipe';

const ZONA = 'America/Argentina/Buenos_Aires';
const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA });
const HORA = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: ZONA,
});
const FECHA = new FechaPipe();

/**
 * Fecha y hora de una sincronización o de una compra, en Argentina: «Hoy, 13:42» si es del día, «Ayer, 19:40» si es
 * del día anterior y, si no, «10/12/2026 18:05».
 */
export function fechaBreve(valor: string, ahora = new Date()): string {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return '';
  const dia = DIA.format(fecha);
  if (dia === DIA.format(ahora)) return `Hoy, ${HORA.format(fecha)}`;
  if (dia === diaAnterior(ahora)) return `Ayer, ${HORA.format(fecha)}`;
  return FECHA.transform(fecha, 'hora');
}

/** Día calendario anterior al indicado, en Argentina (`AAAA-MM-DD`). */
function diaAnterior(ahora: Date): string {
  const [anio, mes, dia] = DIA.format(ahora).split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia - 1)).toISOString().slice(0, 10);
}

/** Día calendario de hoy en Argentina, `AAAA-MM-DD`, como lo espera un campo de fecha. */
export function hoyEnArgentina(ahora = new Date()): string {
  return DIA.format(ahora);
}
