import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';
import { porcentajeSchema } from '../../shared/porcentaje';

/** Formulario completo de edición. El nombre del medio es fijo y no se edita. */
export const medioPagoEdicionSchema = z
  .object({
    requiereProcesamiento: z.boolean(),
    /** De 0 a 100, con hasta dos decimales. Informativa (RNS-MPG-02). */
    comisionPorcentaje: porcentajeSchema,
  })
  .strict()
  .meta({ id: 'MedioPagoEdicion' });
export type MedioPagoEdicionDto = z.infer<typeof medioPagoEdicionSchema>;

export const medioPagoPaginaSchema = esquemaPagina({ ordenables: ['id', 'nombre'] });
export type MedioPagoPaginaDto = z.infer<typeof medioPagoPaginaSchema>;
