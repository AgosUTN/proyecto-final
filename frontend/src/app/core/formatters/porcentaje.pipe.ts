import { Pipe, PipeTransform } from '@angular/core';

const FORMATOS = new Map<number, Intl.NumberFormat>();

function formato(decimales: number): Intl.NumberFormat {
  let f = FORMATOS.get(decimales);
  if (!f) {
    f = new Intl.NumberFormat('es-AR', { maximumFractionDigits: decimales });
    FORMATOS.set(decimales, f);
  }
  return f;
}

/**
 * Porcentaje con formato argentino. Recibe el valor ya expresado en porcentaje (38.3, no 0.383):
 * {{ margen | porcentaje }} → `38,3 %`. Admite más decimales para tasas: {{ comision | porcentaje: 2 }} → `2,75 %`.
 * Sin valor, devuelve una cadena vacía.
 */
@Pipe({ name: 'porcentaje' })
export class PorcentajePipe implements PipeTransform {
  transform(valor: number | null | undefined, decimales = 1): string {
    return valor == null ? '' : `${formato(decimales).format(valor)} %`;
  }
}
