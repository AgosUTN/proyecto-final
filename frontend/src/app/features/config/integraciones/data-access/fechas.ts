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
 * Fecha y hora de una sincronización, en Argentina: «Hoy, 13:42» si es del día; si no, «10/12/2026 18:05».
 */
export function fechaBreve(valor: string, ahora = new Date()): string {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return '';
  return DIA.format(fecha) === DIA.format(ahora)
    ? `Hoy, ${HORA.format(fecha)}`
    : FECHA.transform(fecha, 'hora');
}
