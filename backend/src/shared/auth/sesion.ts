import type { CookieOptions } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { claveDerivada } from '../cifrado';

/** Cookie que transporta el JWT de la sesión. */
export const COOKIE_SESION = 'access_token';

/** Costo de `bcrypt` para las contraseñas (convenciones, sección 6.1). */
export const COSTO_BCRYPT = 10;

/** Cookie del inicio de sesión a la espera del segundo paso (convenciones, sección 6.2). Solo viaja a `/api/auth`. */
export const COOKIE_DESAFIO = 'verificacion_pendiente';

/** Tiempo para completar el segundo paso del inicio de sesión, en segundos. */
export const DURACION_DESAFIO = 5 * 60;

export interface SesionVerificada {
  idUsuario: number;
  /** Momento de emisión del token (`iat`), en segundos desde 1970. */
  emitida: number;
}

/** Segundo en curso, como lo registra un JWT. */
function segundoActual(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Primer segundo a partir del cual una sesión es válida cuando se cierran las anteriores: el siguiente al actual, para
 * que tampoco sirva una sesión emitida en este mismo segundo. Se guarda en `USUARIO.sesiones_validas_desde`.
 */
export function cierreDeSesionesAnteriores(): Date {
  return new Date((segundoActual() + 1) * 1000);
}

/** Si una sesión se emitió antes del cierre de sesiones del usuario (cambio o restablecimiento de la contraseña). */
export function esSesionCerrada(sesion: SesionVerificada, validasDesde: Date | null | undefined): boolean {
  return validasDesde != null && sesion.emitida * 1000 < validasDesde.getTime();
}

/**
 * Firma el JWT de la sesión. El payload solo lleva el id del usuario (`sub`); los permisos se leen de la base. Si el
 * usuario tiene un cierre de sesiones posterior a este instante, el token se emite con esa fecha para que sea válido.
 */
export function firmarSesion(idUsuario: number, validasDesde?: Date | null): string {
  const emitida = Math.max(segundoActual(), validasDesde ? Math.ceil(validasDesde.getTime() / 1000) : 0);
  return jwt.sign({ iat: emitida }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(idUsuario),
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

/** Id del usuario (`sub`) de un payload ya verificado, o `null`. */
function idDe(payload: string | jwt.JwtPayload): number | null {
  const id = typeof payload === 'object' ? Number(payload.sub) : NaN;
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Verifica el JWT y devuelve el usuario y la emisión de la sesión, o `null` si es inválido o está vencido. */
export function verificarSesion(token: string): SesionVerificada | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    const idUsuario = idDe(payload);
    const emitida = typeof payload === 'object' ? payload.iat : undefined;
    return idUsuario && typeof emitida === 'number' ? { idUsuario, emitida } : null;
  } catch {
    return null;
  }
}

/** Clave propia del desafío, distinta de la de la sesión: un desafío nunca sirve como `access_token`. */
function claveDelDesafio(): Buffer {
  return claveDerivada('desafio-inicio-sesion');
}

/** Firma el desafío del inicio de sesión: identifica a quien ya ingresó su contraseña y debe el segundo paso. */
export function firmarDesafio(idUsuario: number): string {
  return jwt.sign({}, claveDelDesafio(), {
    algorithm: 'HS256',
    subject: String(idUsuario),
    expiresIn: DURACION_DESAFIO,
  });
}

/** Verifica el desafío y devuelve el id del usuario, o `null` si es inválido o está vencido. */
export function verificarDesafio(token: string): number | null {
  try {
    return idDe(jwt.verify(token, claveDelDesafio(), { algorithms: ['HS256'] }));
  } catch {
    return null;
  }
}

/** Opciones de la cookie de sesión: httpOnly, `sameSite: 'strict'` y `secure` en producción. */
export function opcionesCookieSesion(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: env.NODE_ENV === 'production',
    path: '/',
  };
}

/** Opciones para emitir la cookie, con la misma duración que el token. */
export function opcionesCookieNueva(): CookieOptions {
  return { ...opcionesCookieSesion(), maxAge: env.JWT_EXPIRES_IN * 1000 };
}

/** Opciones de la cookie del desafío: como la de sesión, pero limitada a las rutas de `/api/auth`. */
export function opcionesCookieDesafio(): CookieOptions {
  return { ...opcionesCookieSesion(), path: '/api/auth' };
}

/** Opciones para emitir la cookie del desafío, con su duración. */
export function opcionesCookieDesafioNueva(): CookieOptions {
  return { ...opcionesCookieDesafio(), maxAge: DURACION_DESAFIO * 1000 };
}
