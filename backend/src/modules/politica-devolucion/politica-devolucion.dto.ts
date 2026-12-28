import { z } from 'zod';

export const politicaDevolucionDetalleDto = z
  .object({
    diasHastaSinMotivo: z.number().int(),
    diasHastaSinMotivoDistancia: z.number().int(),
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'PoliticaDevolucionDetalle' });
export type PoliticaDevolucionDetalleDto = z.infer<typeof politicaDevolucionDetalleDto>;
