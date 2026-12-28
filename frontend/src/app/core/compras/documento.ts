import { cantidad } from '@core/formatters/texto';
import { PlanCuotas, textoDeVencimientos } from '@shared/data-access/vencimientos';

// Cálculos comunes a los documentos de compra (orden, recepción, factura y nota de crédito), con los mismos criterios
// que la API: los importes se operan en centavos.

/** Mayor importe que admite una columna DECIMAL(12,2). */
export const IMPORTE_MAXIMO = 9_999_999_999.99;

export const enCentavos = (importe: number): number => Math.round(importe * 100);

/** Cantidad × precio, en pesos; `null` si falta alguno de los dos o la cantidad no es un entero mayor que 0. */
export function subtotalDeLinea(unidades: number | null, precio: number | null): number | null {
  if (unidades === null || precio === null) return null;
  if (!Number.isInteger(unidades) || unidades < 1) return null;
  return (enCentavos(precio) * unidades) / 100;
}

/** Suma de importes en pesos. Los que faltan no suman. */
export function sumarImportes(importes: readonly (number | null)[]): number {
  return importes.reduce<number>((suma, importe) => suma + enCentavos(importe ?? 0), 0) / 100;
}

/** Plan de cuotas: «3 cuotas, a 30, 60 y 90 días de la factura». */
export function textoDelPlan(plan: PlanCuotas): string {
  const vencimientos = textoDeVencimientos(plan);
  return `${cantidad(plan.cantidadCuotas, 'cuota', 'cuotas')}, ${vencimientos.charAt(0).toLowerCase()}${vencimientos.slice(1)}`;
}

/** Formatos de un documento escaneado (remito, factura), igual que valida el backend por su contenido. */
export const TIPOS_DOCUMENTO = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const DOCUMENTO_TAMANIO_MAXIMO = 10 * 1024 * 1024;

/** Por qué un archivo no puede adjuntarse como documento escaneado; `null` si se admite. */
export function errorDeDocumento(archivo: Pick<File, 'type' | 'size'>): string | null {
  if (!TIPOS_DOCUMENTO.includes(archivo.type)) {
    return 'El archivo debe ser un PDF o una imagen JPG, PNG o WebP.';
  }
  return archivo.size > DOCUMENTO_TAMANIO_MAXIMO ? 'El archivo supera el máximo de 10 MB.' : null;
}
