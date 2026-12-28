/** Cuota que se pacta con el cliente al registrar la venta (RNS-CUO-08). El importe, en pesos. */
export interface CuotaPactada {
  importe: number;
  /** Día calendario, `AAAA-MM-DD`. */
  fechaVencimiento: string;
  /** La cuota se cobra al registrar la venta. */
  pagada: boolean;
}

export const aCentavos = (pesos: number) => Math.round(pesos * 100);

function comoDia(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/** Día calendario de hoy, `AAAA-MM-DD`, en la zona horaria del equipo. */
export function diaDeHoy(): string {
  return comoDia(new Date());
}

/** Suma días a un día calendario `AAAA-MM-DD`. */
export function sumarDias(dia: string, dias: number): string {
  const [anio, mes, numero] = dia.split('-').map(Number);
  return comoDia(new Date(anio, mes - 1, numero + dias));
}

/**
 * Cuota única que la API genera sin cuotas pactadas: el total de la venta con vencimiento según el plazo de pago del
 * cliente. Con plazo 0, la venta es de contado y la cuota queda cobrada (decisiones de implementación, CUOTA).
 */
export function cuotaSegunPlazo(total: number, plazo: number, hoy = diaDeHoy()): CuotaPactada {
  return { importe: total, fechaVencimiento: sumarDias(hoy, plazo), pagada: plazo === 0 };
}

/** Suma de los importes de las cuotas, en pesos. */
export function sumaDeCuotas(cuotas: readonly CuotaPactada[]): number {
  return cuotas.reduce((suma, cuota) => suma + aCentavos(cuota.importe), 0) / 100;
}

/** Importe que queda a crédito: las cuotas que no se cobran al registrar la venta (RNS-CLI-03). */
export function importeACredito(cuotas: readonly CuotaPactada[]): number {
  return sumaDeCuotas(cuotas.filter((cuota) => !cuota.pagada));
}
