import { CuotaDto } from './models/ventas.dto';

/** Cuota impaga de una venta mayorista que se edita. El importe, en pesos; el vencimiento, `AAAA-MM-DD`. */
export interface CuotaImpaga {
  importe: number;
  fechaVencimiento: string;
  /** Lo que ya se cobró de la cuota: su importe no puede ser menor. */
  cobrado: number;
}

/** Fila de la tabla de cuotas de una venta que se edita: una cobrada, que no cambia, o una impaga. */
export interface FilaCuota extends CuotaImpaga {
  numero: number;
  fechaPago: string | null;
  /** Posición entre las impagas; -1 en una cobrada. */
  indice: number;
}

export const aCentavos = (pesos: number) => Math.round(pesos * 100);

/** Día calendario, `AAAA-MM-DD`, en la zona horaria del equipo. */
export function comoDia(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/** Día calendario que resulta de sumar días a una fecha. */
export function diaMas(fecha: Date, dias: number): string {
  return comoDia(new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias));
}

export function impagasDe(cuotas: readonly CuotaDto[]): CuotaImpaga[] {
  return cuotas
    .filter((cuota) => cuota.fechaPago === null)
    .map((cuota) => ({
      importe: cuota.importe,
      fechaVencimiento: cuota.fechaVencimiento,
      cobrado: cuota.importeCobrado,
    }));
}

export function sumaDeImpagas(cuotas: readonly CuotaImpaga[]): number {
  return cuotas.reduce((suma, cuota) => suma + aCentavos(cuota.importe), 0) / 100;
}

/**
 * Ajusta las cuotas impagas para que sumen el resto de la venta. Lo que aumenta se agrega a la última; lo que disminuye
 * se descuenta desde la última, sin dejar una cuota por debajo de lo que ya se cobró de ella. Sin cuotas impagas, el
 * aumento forma una nueva con el vencimiento indicado. Es una propuesta: quien edita la venta la modifica.
 */
export function ajustarImpagas(
  cuotas: readonly CuotaImpaga[],
  resto: number,
  vencimiento: string,
): CuotaImpaga[] {
  let diferencia = aCentavos(resto) - aCentavos(sumaDeImpagas(cuotas));
  if (diferencia === 0) return [...cuotas];
  if (diferencia > 0) {
    const ultima = cuotas.at(-1);
    if (!ultima) return [{ importe: resto, fechaVencimiento: vencimiento, cobrado: 0 }];
    return [
      ...cuotas.slice(0, -1),
      { ...ultima, importe: (aCentavos(ultima.importe) + diferencia) / 100 },
    ];
  }
  const ajustadas = cuotas.map((cuota) => ({ ...cuota }));
  for (let i = ajustadas.length - 1; i >= 0 && diferencia < 0; i--) {
    const cuota = ajustadas[i];
    const quita = Math.min(aCentavos(cuota.importe) - aCentavos(cuota.cobrado), -diferencia);
    cuota.importe = (aCentavos(cuota.importe) - quita) / 100;
    diferencia += quita;
  }
  return ajustadas.filter((cuota) => cuota.importe > 0);
}
