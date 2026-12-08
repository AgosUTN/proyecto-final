import { z } from 'zod';

export const condicionPagoFilaDto = z
  .object({
    id: z.number().int(),
    nombre: z.string(),
    cantidadCuotas: z.number().int(),
    diasPrimeraCuota: z.number().int(),
    diasEntreCuotas: z.number().int(),
    activo: z.boolean(),
  })
  .meta({ id: 'CondicionPagoFila' });
export type CondicionPagoFilaDto = z.infer<typeof condicionPagoFilaDto>;

export const condicionPagoDetalleDto = condicionPagoFilaDto
  .extend({
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'CondicionPagoDetalle' });
export type CondicionPagoDetalleDto = z.infer<typeof condicionPagoDetalleDto>;
