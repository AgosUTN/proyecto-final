import { z } from 'zod';
import { porcentajeSchema } from '../../shared/porcentaje';

/** El registro es único: la lectura no recibe parámetros. */
export const toleranciaCompraConsultaSchema = z.object({}).strict();

/** Formulario completo de edición: las tres tolerancias, de 0 a 100 con hasta dos decimales. */
export const toleranciaCompraEdicionSchema = z
  .object({
    toleranciaPrecioPorcentaje: porcentajeSchema,
    toleranciaCantidadPorcentaje: porcentajeSchema,
    toleranciaTotalPorcentaje: porcentajeSchema,
  })
  .strict()
  .meta({ id: 'ToleranciaCompraEdicion' });
export type ToleranciaCompraEdicionDto = z.infer<typeof toleranciaCompraEdicionSchema>;
