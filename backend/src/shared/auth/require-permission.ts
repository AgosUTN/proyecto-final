import type { RequestHandler } from 'express';
import { ApiError, ERRORES_GENERALES } from '../http/api-error';
import { permisosDeRol, type Permiso } from './permisos';

/**
 * Exige que el usuario de la sesión tenga el permiso o, si se indican varios, al menos uno de ellos. Responde 403
 * `SIN_PERMISO` si no tiene ninguno.
 */
export function requirePermission(...permisos: [Permiso, ...Permiso[]]): RequestHandler {
  return (_req, res, next) => {
    const usuario = res.locals.usuario;
    if (!usuario) throw new ApiError(ERRORES_GENERALES.SESION_INVALIDA);
    const otorgados = permisosDeRol(usuario.rol);
    if (!permisos.some((permiso) => otorgados.includes(permiso))) {
      throw new ApiError(ERRORES_GENERALES.SIN_PERMISO);
    }
    next();
  };
}
