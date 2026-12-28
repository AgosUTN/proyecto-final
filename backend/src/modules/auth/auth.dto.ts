import { z } from 'zod';
import { permisoSchema } from '../../shared/auth/permisos';

/** Usuario de la sesión: `nombre` es el nombre de usuario y `rol`, el nombre del rol. */
export const usuarioSesionDto = z
  .object({
    id: z.number().int(),
    nombre: z.string(),
    rol: z.string(),
    permisos: z.array(permisoSchema),
  })
  .meta({ id: 'UsuarioSesion' });
export type UsuarioSesionDto = z.infer<typeof usuarioSesionDto>;

/**
 * Resultado del inicio de sesión. Con la verificación en dos pasos activa, `segundoFactor` es verdadero, `usuario` es
 * nulo y la sesión se emite al verificar el código.
 */
export const inicioSesionDto = z
  .object({
    usuario: usuarioSesionDto.nullable(),
    segundoFactor: z.boolean(),
  })
  .meta({ id: 'InicioSesion' });
export type InicioSesionDto = z.infer<typeof inicioSesionDto>;

/** Datos de la propia cuenta. */
export const perfilDto = z
  .object({
    id: z.number().int(),
    nombreUsuario: z.string(),
    email: z.string(),
    /** Nombre del rol asignado. */
    rol: z.string(),
    /** Fecha y hora del último inicio de sesión (ISO 8601, UTC). */
    ultimoAcceso: z.iso.datetime().nullable(),
    /** Si la verificación en dos pasos con una aplicación de autenticador está activa. */
    autenticadorActivo: z.boolean(),
    /** Fecha y hora de la activación (ISO 8601, UTC); nula si no está activa. */
    autenticadorActivoDesde: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Perfil' });
export type PerfilDto = z.infer<typeof perfilDto>;

/** Envío de un código de verificación por correo electrónico. */
export const codigoEnviadoDto = z
  .object({
    /** Dirección a la que se envió, con su parte local oculta: `br•••@dominio.com`. */
    destino: z.string(),
    minutosDeVigencia: z.number().int(),
  })
  .meta({ id: 'CodigoEnviado' });
export type CodigoEnviadoDto = z.infer<typeof codigoEnviadoDto>;

/** Clave para registrar la cuenta en la aplicación de autenticador. */
export const claveAutenticadorDto = z
  .object({
    /** Código QR como imagen PNG, en una URL de datos. */
    qr: z.string(),
    /** La misma clave, en base32, para ingresarla a mano. */
    clave: z.string(),
  })
  .meta({ id: 'ClaveAutenticador' });
export type ClaveAutenticadorDto = z.infer<typeof claveAutenticadorDto>;
