import { z } from 'zod';

export const configuracionVencimientosDetalleDto = z
  .object({
    /** Un compromiso sin pago está «por vencer» si vence dentro de esta cantidad de días. */
    diasAnticipacionVencimientos: z.number().int(),
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'ConfiguracionVencimientosDetalle' });
export type ConfiguracionVencimientosDetalleDto = z.infer<typeof configuracionVencimientosDetalleDto>;
