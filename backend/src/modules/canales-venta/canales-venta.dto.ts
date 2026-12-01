import { z } from 'zod';
import { NombreCanalVenta } from './canal-venta.entity';

export const canalVentaFilaDto = z
  .object({
    id: z.number().int(),
    nombre: z.enum(NombreCanalVenta),
    comisionPorcentaje: z.number(),
    esAutomatizado: z.boolean(),
    requiereEnvio: z.boolean(),
  })
  .meta({ id: 'CanalVentaFila' });
export type CanalVentaFilaDto = z.infer<typeof canalVentaFilaDto>;

export const canalVentaDetalleDto = canalVentaFilaDto
  .extend({
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'CanalVentaDetalle' });
export type CanalVentaDetalleDto = z.infer<typeof canalVentaDetalleDto>;
