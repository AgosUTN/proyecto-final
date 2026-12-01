import { z } from 'zod';

/**
 * Porcentaje de 0 a 100 con hasta dos decimales, como las comisiones de canales y medios de pago. Se guarda como
 * `DECIMAL(5,2)` y viaja como número.
 */
export const porcentajeSchema = z
  .number()
  .min(0)
  .max(100)
  .refine((valor) => Math.abs(valor * 100 - Math.round(valor * 100)) < 1e-6, { abort: true });

/** Redondea un porcentaje validado a dos decimales, para guardar exactamente lo que se mostró. */
export function redondearPorcentaje(valor: number): number {
  return Math.round(valor * 100) / 100;
}
