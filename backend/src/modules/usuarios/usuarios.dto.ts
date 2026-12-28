import { z } from 'zod';

export const usuarioFilaDto = z
  .object({
    id: z.number().int(),
    nombreUsuario: z.string(),
    email: z.string(),
    rolId: z.number().int(),
    /** Nombre del rol asignado. */
    rol: z.string(),
    activo: z.boolean(),
    /** Fecha y hora del último inicio de sesión (ISO 8601, UTC); nula si nunca inició sesión. */
    ultimoAcceso: z.iso.datetime().nullable(),
    /** Si el usuario tiene activa la verificación en dos pasos con una aplicación de autenticador. */
    autenticadorActivo: z.boolean(),
  })
  .meta({ id: 'UsuarioFila' });
export type UsuarioFilaDto = z.infer<typeof usuarioFilaDto>;

export const usuarioDetalleDto = usuarioFilaDto
  .extend({
    /** Si el rol asignado está activo. Un rol inactivo no otorga permisos. */
    rolActivo: z.boolean(),
    /** Fecha y hora del alta (ISO 8601, UTC). */
    fechaCreacion: z.iso.datetime(),
  })
  .meta({ id: 'UsuarioDetalle' });
export type UsuarioDetalleDto = z.infer<typeof usuarioDetalleDto>;
