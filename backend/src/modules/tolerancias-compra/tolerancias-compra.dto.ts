import { z } from 'zod';

export const toleranciaCompraDetalleDto = z
  .object({
    toleranciaPrecioPorcentaje: z.number(),
    toleranciaCantidadPorcentaje: z.number(),
    toleranciaTotalPorcentaje: z.number(),
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'ToleranciaCompraDetalle' });
export type ToleranciaCompraDetalleDto = z.infer<typeof toleranciaCompraDetalleDto>;
