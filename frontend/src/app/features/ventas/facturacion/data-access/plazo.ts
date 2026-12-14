/** Día calendario en Argentina, `AAAA-MM-DD`. */
function diaEnArgentina(instante: Date): string {
  return instante.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
}

/** Último día para emitir la factura de una venta: el último del mes en que se realizó (RG 1415). */
export function limiteDeFacturacion(fechaVenta: string): string {
  const [anio, mes] = diaEnArgentina(new Date(fechaVenta)).split('-').map(Number);
  return new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
}

export function fueraDePlazo(fechaVenta: string, ahora = new Date()): boolean {
  return limiteDeFacturacion(fechaVenta) < diaEnArgentina(ahora);
}

/** Último día del mes anterior: las ventas hasta esa fecha están fuera del plazo de facturación. */
export function ultimoDiaFueraDePlazo(ahora = new Date()): string {
  const [anio, mes] = diaEnArgentina(ahora).split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, 0)).toISOString().slice(0, 10);
}
