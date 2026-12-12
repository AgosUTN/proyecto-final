import { CondicionPagoFilaDto } from './models/condicion-pago.dto';

/** Límites de las decisiones de implementación (CONDICION_PAGO), los mismos que valida el backend. */
export const CUOTAS_MAXIMAS = 36;
export const DIAS_MAXIMOS = 365;
export const NOMBRE_MAXIMO = 100;

/** Con más cuotas, los vencimientos se resumen en un rango para que el texto entre en la tabla. */
const CUOTAS_ENUMERADAS = 6;

type Plan = Pick<CondicionPagoFilaDto, 'cantidadCuotas' | 'diasPrimeraCuota' | 'diasEntreCuotas'>;

const numero = (valor: number) => valor.toLocaleString('es-AR');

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
export function textoDeVencimientos({
  cantidadCuotas,
  diasPrimeraCuota,
  diasEntreCuotas,
}: Plan): string {
  const dias = Array.from(
    { length: cantidadCuotas },
    (_, i) => diasPrimeraCuota + i * diasEntreCuotas,
  );
  const ultimo = dias[dias.length - 1] ?? 0;

  if (cantidadCuotas > CUOTAS_ENUMERADAS) {
    const cada = `cada ${textoDeDias(diasEntreCuotas)}`;
    return diasPrimeraCuota === 0
      ? `Desde el día de la factura hasta ${textoDeDias(ultimo)} después, ${cada}`
      : `De ${numero(diasPrimeraCuota)} a ${textoDeDias(ultimo)} de la factura, ${cada}`;
  }

  const posteriores = dias.filter((d) => d > 0);
  const aDias = (valores: number[]) =>
    valores.length === 1 && valores[0] === 1
      ? 'a 1 día'
      : `a ${enumerar(valores.map(numero))} días`;

  if (posteriores.length === 0) return 'El día de la factura';
  if (posteriores.length === dias.length) {
    const texto = aDias(posteriores);
    return `${texto.charAt(0).toUpperCase()}${texto.slice(1)} de la factura`;
  }
  return `El día de la factura y ${aDias(posteriores)}`;
}
