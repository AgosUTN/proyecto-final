import type { RequestHandler } from 'express';
import type { Usuario } from '../../modules/usuarios/usuario.entity';
import { usuariosService } from '../../modules/usuarios/usuarios.service';
import { ApiError, ERRORES_GENERALES } from '../http/api-error';
import { contextoSesion } from './contexto-sesion';
import { COOKIE_SESION, esSesionCerrada, verificarSesion } from './sesion';

declare global {
  namespace Express {
    interface Locals {
      /** Usuario de la sesión, con su rol. Lo carga `autenticar`. */
      usuario: Usuario;
    }
  }
}

/**
 * Verifica la cookie de sesión y carga el usuario activo con su rol en `res.locals.usuario`. Los permisos se leen de
 * la base en cada request, de modo que un cambio de permisos o una desactivación rige de inmediato. Una sesión iniciada
 * antes del último cambio de contraseña del usuario no es válida (decisiones de implementación, USUARIO). Sin sesión
 * válida responde 401 `SESION_INVALIDA`. El resto de la request corre con el usuario en `contextoSesion`, que la auditoría usa
 * para registrar quién hizo cada cambio (convenciones, sección 7.4).
 */
export const autenticar: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies?.[COOKIE_SESION];
  const sesion = typeof token === 'string' ? verificarSesion(token) : null;
  const usuario = sesion ? await usuariosService.obtenerSesion(sesion.idUsuario) : null;
  if (!sesion || !usuario || esSesionCerrada(sesion, usuario.sesionesValidasDesde)) {
    throw new ApiError(ERRORES_GENERALES.SESION_INVALIDA);
  }
  res.locals.usuario = usuario;
  contextoSesion.ejecutar(usuario.id, next);
};
