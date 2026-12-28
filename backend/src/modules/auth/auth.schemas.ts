import { z } from 'zod';

export const loginSchema = z
  .object({
    nombreUsuario: z.string().trim().min(1).max(50),
    // bcrypt solo considera los primeros 72 bytes
    contrasena: z.string().min(1).max(72),
  })
  .strict()
  .meta({ id: 'Login' });
export type LoginDto = z.infer<typeof loginSchema>;

/** De dónde sale el código: la aplicación de autenticador o el correo electrónico del usuario. */
export const METODOS_DE_VERIFICACION = ['APLICACION', 'CORREO'] as const;
export type MetodoVerificacion = (typeof METODOS_DE_VERIFICACION)[number];

/** Código de 6 dígitos, de la aplicación de autenticador o del correo electrónico. */
const codigo = z
  .string()
  .trim()
  .regex(/^\d{6}$/);
const metodo = z.enum(METODOS_DE_VERIFICACION);
/** Contraseña vigente: se compara, no se valida su largo mínimo. */
const contrasenaVigente = z.string().min(1).max(72);

export const codigoVerificacionSchema = z.object({ codigo, metodo }).strict().meta({ id: 'CodigoVerificacion' });
export type CodigoVerificacionDto = z.infer<typeof codigoVerificacionSchema>;

export const cambioContrasenaSchema = z
  .object({
    contrasenaActual: contrasenaVigente,
    /** RNS-USU-03: de 8 a 72 caracteres, como la que define el administrador. */
    contrasenaNueva: z.string().min(8).max(72),
    codigo,
    metodo,
  })
  .strict()
  .meta({ id: 'CambioContrasena' });
export type CambioContrasenaDto = z.infer<typeof cambioContrasenaSchema>;

export const autenticadorInicioSchema = z
  .object({ contrasena: contrasenaVigente })
  .strict()
  .meta({ id: 'AutenticadorInicio' });
export type AutenticadorInicioDto = z.infer<typeof autenticadorInicioSchema>;

export const autenticadorActivacionSchema = z.object({ codigo }).strict().meta({ id: 'AutenticadorActivacion' });
export type AutenticadorActivacionDto = z.infer<typeof autenticadorActivacionSchema>;

export const autenticadorBajaSchema = z
  .object({ contrasena: contrasenaVigente, codigo, metodo })
  .strict()
  .meta({ id: 'AutenticadorBaja' });
export type AutenticadorBajaDto = z.infer<typeof autenticadorBajaSchema>;
