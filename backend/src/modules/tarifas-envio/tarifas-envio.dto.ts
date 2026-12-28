import { z } from 'zod';
import { Provincia } from '../../shared/direccion';

export const tarifaEnvioFilaDto = z
  .object({
    id: z.number().int(),
    provincia: z.enum(Provincia),
    importe: z.number().nullable(),
    diasEntrega: z.number().int(),
  })
  .meta({ id: 'TarifaEnvioFila' });
export type TarifaEnvioFilaDto = z.infer<typeof tarifaEnvioFilaDto>;

export const tarifaEnvioDetalleDto = tarifaEnvioFilaDto
  .extend({
    /** Fecha y hora de la última modificación (ISO 8601, UTC). */
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'TarifaEnvioDetalle' });
export type TarifaEnvioDetalleDto = z.infer<typeof tarifaEnvioDetalleDto>;

export const configuracionEnvioDto = z
  .object({
    montoMinimoEnvioGratis: z.number().nullable(),
    fechaUltimaModificacion: z.iso.datetime(),
  })
  .meta({ id: 'ConfiguracionEnvio' });
export type ConfiguracionEnvioDto = z.infer<typeof configuracionEnvioDto>;

/** Envío que el sistema propone para una venta con envío; quien la registra lo puede cambiar. */
export const propuestaEnvioDto = z
  .object({
    provincia: z.enum(Provincia),
    /** Importe propuesto; `null` si la tarifa no tiene importe y no corresponde el envío gratuito. */
    importe: z.number().nullable(),
    /** Si el importe es 0 porque el total alcanza el mínimo para el envío gratuito. */
    envioGratis: z.boolean(),
    diasEntrega: z.number().int(),
    /** Día de entrega estimado si la venta se registra hoy (AAAA-MM-DD, zona de Argentina). */
    fechaEntregaEstimada: z.iso.date(),
  })
  .meta({ id: 'PropuestaEnvio' });
export type PropuestaEnvioDto = z.infer<typeof propuestaEnvioDto>;
