/**
 * Texto de los vencimientos de un plan de cuotas, con la misma redacción que la interfaz
 * (`frontend/src/app/shared/data-access/vencimientos.ts`). Lo usan los documentos que informan una condición de pago,
 * como el PDF de la orden de compra.
 */

/** Con más cuotas, los vencimientos se resumen en un rango para que el texto no se extienda. */
const CUOTAS_ENUMERADAS = 6;

/** Plan de cuotas de una condición de pago, o el que copió una orden de compra al emitirse. */
export interface PlanCuotas {
  cantidadCuotas: number;
  diasPrimeraCuota: number;
  diasEntreCuotas: number;
}

const formato = new Intl.NumberFormat('es-AR');
const numero = (valor: number) => formato.format(valor);

/** Cantidad de días: «1 día», «30 días». */
export function textoDeDias(dias: number): string {
  return dias === 1 ? '1 día' : `${numero(dias)} días`;
}

/** Une una lista como en un texto: «30, 60 y 90». */
function enumerar(valores: string[]): string {
  return valores.length < 2
    ? (valores[0] ?? '')
    : `${valores.slice(0, -1).join(', ')} y ${valores[valores.length - 1]}`;
}

/**
 * Vencimientos de las cuotas, contados desde la emisión de la factura: «A 30, 60 y 90 días de la factura», «El día de
 * la factura» o, con más de seis cuotas, el rango con su frecuencia.
 */
export function textoDeVencimientos({ cantidadCuotas, diasPrimeraCuota, diasEntreCuotas }: PlanCuotas): string {
  const dias = Array.from({ length: cantidadCuotas }, (_, i) => diasPrimeraCuota + i * diasEntreCuotas);
  const ultimo = dias[dias.length - 1] ?? 0;

  if (cantidadCuotas > CUOTAS_ENUMERADAS) {
    const cada = `cada ${textoDeDias(diasEntreCuotas)}`;
    return diasPrimeraCuota === 0
      ? `Desde el día de la factura hasta ${textoDeDias(ultimo)} después, ${cada}`
      : `De ${numero(diasPrimeraCuota)} a ${textoDeDias(ultimo)} de la factura, ${cada}`;
  }

  const posteriores = dias.filter((d) => d > 0);
  const aDias = (valores: number[]) =>
    valores.length === 1 && valores[0] === 1 ? 'a 1 día' : `a ${enumerar(valores.map(numero))} días`;

  if (posteriores.length === 0) return 'El día de la factura';
  if (posteriores.length === dias.length) {
    const texto = aDias(posteriores);
    return `${texto.charAt(0).toUpperCase()}${texto.slice(1)} de la factura`;
  }
  return `El día de la factura y ${aDias(posteriores)}`;
}
