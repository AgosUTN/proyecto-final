import { z } from 'zod';
import { NombreMedioPago } from './medio-pago.entity';

export const medioPagoFilaDto = z
  .object({
    id: z.number().int(),
    nombre: z.enum(NombreMedioPago),
    requiereProcesamiento: z.boolean(),
    comisionPorcentaje: z.number(),
  })
  .meta({ id: 'MedioPagoFila' });
export type MedioPagoFilaDto = z.infer<typeof medioPagoFilaDto>;

export const medioPagoDetalleDto = medioPagoFilaDto
  .extend({
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'MedioPagoDetalle' });
export type MedioPagoDetalleDto = z.infer<typeof medioPagoDetalleDto>;
