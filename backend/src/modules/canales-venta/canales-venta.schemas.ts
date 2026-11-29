import { z } from 'zod';
import { esquemaPagina } from '../../shared/http/paginacion';
import { porcentajeSchema } from '../../shared/porcentaje';

/** Formulario completo de edición. El nombre del canal es fijo y no se edita. */
export const canalVentaEdicionSchema = z
  .object({
    /** De 0 a 100, con hasta dos decimales. Informativa (RNS-CAN-03). */
    comisionPorcentaje: porcentajeSchema,
    esAutomatizado: z.boolean(),
    requiereEnvio: z.boolean(),
  })
  .strict()
  .meta({ id: 'CanalVentaEdicion' });
export type CanalVentaEdicionDto = z.infer<typeof canalVentaEdicionSchema>;

export const canalVentaPaginaSchema = esquemaPagina({ ordenables: ['id', 'nombre'] });
export type CanalVentaPaginaDto = z.infer<typeof canalVentaPaginaSchema>;
