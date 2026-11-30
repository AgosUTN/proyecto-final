import { z } from 'zod';
import { esquemaPagina, filtroInactivos } from '../../shared/http/paginacion';

/** Letras sin tilde, números, punto, guion y guion bajo: el nombre se escribe al iniciar sesión. */
const FORMATO_NOMBRE_USUARIO = /^[A-Za-z0-9._-]+$/;

/** Contraseña de un empleado: de 8 a 72 caracteres (bcrypt solo considera los primeros 72 bytes). */
const contrasena = z.string().min(8).max(72);

const campos = {
  nombreUsuario: z.string().trim().min(1).max(50).regex(FORMATO_NOMBRE_USUARIO),
  /** Se guarda en minúsculas. */
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  /** Rol activo que se asigna al usuario. */
  rolId: z.number().int().positive(),
};

/** Alta de un empleado: el administrador define la contraseña inicial (RNS-USU-03). */
export const usuarioAltaSchema = z
  .object({ ...campos, contrasena })
  .strict()
  .meta({ id: 'UsuarioAlta' });
export type UsuarioAltaDto = z.infer<typeof usuarioAltaSchema>;

/**
 * Formulario completo de edición (convenciones, sección 3.2). La contraseña se cambia con la acción de restablecer y
 * el estado, con eliminar y reactivar.
 */
export const usuarioEdicionSchema = z.object(campos).strict().meta({ id: 'UsuarioEdicion' });
export type UsuarioEdicionDto = z.infer<typeof usuarioEdicionSchema>;

/** Nueva contraseña que define el administrador. */
export const restablecerContrasenaSchema = z
  .object({ contrasena })
  .strict()
  .meta({ id: 'RestablecerContrasena' });
export type RestablecerContrasenaDto = z.infer<typeof restablecerContrasenaSchema>;

export const usuarioPaginaSchema = esquemaPagina({
  ordenables: ['nombreUsuario', 'email', 'ultimoAcceso', 'id'],
  filtros: {
    ...filtroInactivos,
    /** Solo los usuarios con ese rol. */
    rolId: z.coerce.number().int().positive().optional(),
  },
});
export type UsuarioPaginaDto = z.infer<typeof usuarioPaginaSchema>;
