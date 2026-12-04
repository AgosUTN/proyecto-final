import { z } from 'zod';
import { direccionDto, Provincia } from '../../shared/direccion';

export const clienteMayoristaFilaDto = z
  .object({
    id: z.number().int(),
    razonSocial: z.string(),
    /** Once dígitos, sin guiones. */
    cuit: z.string(),
    /** Número con dos decimales. Cero indica que el cliente no opera a crédito. */
    limiteCredito: z.number(),
    plazoPagoDefault: z.number().int(),
    /** Localidad y provincia de la dirección de entrega. */
    localidadEntrega: z.string(),
    provinciaEntrega: z.enum(Provincia),
    activo: z.boolean(),
  })
  .meta({ id: 'ClienteMayoristaFila' });
export type ClienteMayoristaFilaDto = z.infer<typeof clienteMayoristaFilaDto>;

export const clienteMayoristaDetalleDto = clienteMayoristaFilaDto
  .extend({
    emailFacturacion: z.string(),
    telefono: z.string(),
    direccionFiscal: direccionDto,
    direccionEntrega: direccionDto,
    /** Cuenta de acceso del cliente, o nulo si no tiene. */
    usuario: z.object({ id: z.number().int(), nombreUsuario: z.string() }).nullable(),
  })
  .meta({ id: 'ClienteMayoristaDetalle' });
export type ClienteMayoristaDetalleDto = z.infer<typeof clienteMayoristaDetalleDto>;
