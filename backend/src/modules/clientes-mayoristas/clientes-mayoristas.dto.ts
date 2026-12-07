import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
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
    /** `null` en un cliente cargado antes de que existiera el atributo: debe completarse antes de su primera venta. */
    condicionIva: z.enum(CondicionIva).nullable(),
    emailFacturacion: z.string(),
    telefono: z.string(),
    direccionFiscal: direccionDto,
    direccionEntrega: direccionDto,
    /** Cuenta de acceso del cliente, o nulo si no tiene. */
    usuario: z.object({ id: z.number().int(), nombreUsuario: z.string() }).nullable(),
  })
  .meta({ id: 'ClienteMayoristaDetalle' });
export type ClienteMayoristaDetalleDto = z.infer<typeof clienteMayoristaDetalleDto>;

/** Usuario que puede asociarse con un cliente mayorista: lo necesario para elegirlo en el formulario. */
export const usuarioDisponibleDto = z
  .object({
    id: z.number().int(),
    nombreUsuario: z.string(),
    email: z.string(),
  })
  .meta({ id: 'UsuarioDisponible' });
export type UsuarioDisponibleDto = z.infer<typeof usuarioDisponibleDto>;
