const ZONA_ARGENTINA = 'America/Argentina/Buenos_Aires';
/** `en-CA` escribe la fecha como `AAAA-MM-DD`. */
const DIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_ARGENTINA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Día de hoy en Argentina, como `AAAA-MM-DD`. */
export function diaDeHoy(ahora = new Date()): string {
  return DIA.format(ahora);
}

/** Suma días a un día calendario `AAAA-MM-DD`. */
export function sumarDias(dia: string, dias: number): string {
  const [anio, mes, numero] = dia.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, numero + dias)).toISOString().slice(0, 10);
}
