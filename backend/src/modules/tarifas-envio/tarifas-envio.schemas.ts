import { z } from 'zod';
import { montoSchema } from '../../shared/dinero';
import { Provincia } from '../../shared/direccion';
import { esquemaPagina } from '../../shared/http/paginacion';

/** Formulario completo de edición de una tarifa. La provincia es fija y no se edita. */
export const tarifaEnvioEdicionSchema = z
  .object({
    /** Sin valor, el envío a esa provincia se informa a mano. */
    importe: montoSchema.nullable(),
    /** De 0 a 60 días corridos. */
    diasEntrega: z.number().int().min(0).max(60),
  })
  .strict()
  .meta({ id: 'TarifaEnvioEdicion' });
export type TarifaEnvioEdicionDto = z.infer<typeof tarifaEnvioEdicionSchema>;

/** Hay una fila por provincia: la página por defecto, de 25, las incluye a todas. */
export const tarifaEnvioPaginaSchema = esquemaPagina({ ordenables: ['provincia', 'id'] });
export type TarifaEnvioPaginaDto = z.infer<typeof tarifaEnvioPaginaSchema>;

export const configuracionEnvioEdicionSchema = z
  .object({
    /** Sin valor, no hay envío gratuito (RNS-VENTA-15). */
    montoMinimoEnvioGratis: montoSchema.nullable(),
  })
  .strict()
  .meta({ id: 'ConfiguracionEnvioEdicion' });
export type ConfiguracionEnvioEdicionDto = z.infer<typeof configuracionEnvioEdicionSchema>;

/** Datos con los que se pide el envío propuesto para una venta que se está cargando. */
export const propuestaEnvioQuerySchema = z
  .object({
    provincia: z.enum(Provincia),
    /** Total de la venta sin el envío, para el envío gratuito. */
    totalSinEnvio: z.coerce.number().pipe(montoSchema),
  })
  .strict();
export type PropuestaEnvioQueryDto = z.infer<typeof propuestaEnvioQuerySchema>;
