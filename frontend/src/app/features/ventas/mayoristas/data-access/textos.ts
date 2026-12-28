import { NOMBRE_PROVINCIA, Provincia } from '@core/estados/nombres';

export type { Provincia };

/** Nombres de las jurisdicciones, en el orden en que se ofrecen en el filtro y en el formulario. */
export const TEXTOS_PROVINCIA = NOMBRE_PROVINCIA;

export const OPCIONES_PROVINCIA = Object.entries(TEXTOS_PROVINCIA) as [Provincia, string][];

/** Plazo de pago: cero indica pago de contado (decisiones de implementación, CLIENTE_MAYORISTA). */
export function textoDePlazoPago(dias: number): string {
  if (dias === 0) return 'Contado';
  return dias === 1 ? '1 día' : `${dias} días`;
}

/** Localidad y provincia en una línea: «Rosario, Santa Fe». */
export function textoDeLocalidad(localidad: string, provincia: Provincia): string {
  return `${localidad}, ${TEXTOS_PROVINCIA[provincia]}`;
}
