import { Pipe, PipeTransform } from '@angular/core';
import { formatearArs } from './ars.pipe';

/** Importe para un campo editable, con formato argentino y sin el signo de pesos: `14.900` o `14.900,50`. */
export function formatearImporte(valor: number): string {
  return formatearArs(valor).replace('$', '');
}

/**
 * Lee un importe escrito a mano. Con coma, los puntos separan miles (`14.900,50`); sin coma, los puntos separan miles
 * si agrupan de a tres cifras (`14.900`) y, si no, marcan los decimales (`14900.5`). Devuelve `null` si el texto no es
 * un número mayor o igual que cero.
 */
export function leerImporte(texto: string): number | null {
  const limpio = texto.replace(/\s/g, '');
  let normal = limpio;
  if (limpio.includes(',')) normal = limpio.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) normal = limpio.replace(/\./g, '');
  return /^\d+(\.\d+)?$/.test(normal) ? Number(normal) : null;
}

/** [value]="linea.precioUnitario | importe" → `14.900`. Sin valor, devuelve una cadena vacía. */
@Pipe({ name: 'importe' })
export class ImportePipe implements PipeTransform {
  transform(valor: number | null | undefined): string {
    return valor == null ? '' : formatearImporte(valor);
  }
}
