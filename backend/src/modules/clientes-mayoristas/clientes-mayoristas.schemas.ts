import { z } from 'zod';
import { CondicionIva } from '../../shared/condicion-iva';
import { cuitSchema } from '../../shared/cuit';
import { montoSchema } from '../../shared/dinero';
import { direccionSchema, Provincia } from '../../shared/direccion';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';

const campos = {
  razonSocial: z.string().trim().min(1).max(150),
  /** Con o sin guiones; se guarda con 11 dígitos. Formato y dígito verificador en el esquema (convenciones, sección 4). */
  cuit: cuitSchema,
  /** Condición frente al IVA: define la letra de la factura de sus ventas. */
  condicionIva: z.enum(CondicionIva),
  /** Se guarda en minúsculas. */
  emailFacturacion: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  /** Con hasta dos decimales. Cero indica que el cliente no opera a crédito. */
  limiteCredito: montoSchema,
  /** De 0 a 365 días. Cero indica pago de contado. */
  plazoPagoDefault: z.number().int().min(0).max(365),
  telefono: z.string().trim().min(6).max(30),
  direccionFiscal: direccionSchema,
  direccionEntrega: direccionSchema,
  /** Cuenta de acceso del cliente, opcional. Debe estar activa y no asociada con otro cliente mayorista. */
  usuarioId: z.number().int().positive().nullable(),
};

export const clienteMayoristaAltaSchema = z.object(campos).strict().meta({ id: 'ClienteMayoristaAlta' });
export type ClienteMayoristaAltaDto = z.infer<typeof clienteMayoristaAltaSchema>;

/** Formulario completo de edición (convenciones, sección 3.2). El estado se cambia con eliminar y reactivar. */
export const clienteMayoristaEdicionSchema = z.object(campos).strict().meta({ id: 'ClienteMayoristaEdicion' });
export type ClienteMayoristaEdicionDto = z.infer<typeof clienteMayoristaEdicionSchema>;

export const clienteMayoristaPaginaSchema = esquemaPagina({
  ordenables: ['razonSocial', 'cuit', 'limiteCredito', 'plazoPagoDefault', 'id'],
  filtros: {
    ...filtroInactivos,
    /** Solo los clientes cuya dirección de entrega está en esa provincia. */
    provincia: z.enum(Provincia).optional(),
  },
});
export type ClienteMayoristaPaginaDto = z.infer<typeof clienteMayoristaPaginaSchema>;

/** Usuarios que el formulario puede ofrecer como cuenta de acceso de un cliente. Búsqueda por nombre o correo (`q`). */
export const usuarioDisponiblePaginaSchema = esquemaPagina({ ordenables: ['nombreUsuario', 'email', 'id'] });
export type UsuarioDisponiblePaginaDto = z.infer<typeof usuarioDisponiblePaginaSchema>;
