import type { Request, Response } from 'express';
import {
  COOKIE_DESAFIO,
  COOKIE_SESION,
  opcionesCookieDesafio,
  opcionesCookieDesafioNueva,
  opcionesCookieNueva,
  opcionesCookieSesion,
} from '../../shared/auth/sesion';
import { AuthMapper } from './auth.mapper';
import type {
  AutenticadorActivacionDto,
  AutenticadorBajaDto,
  AutenticadorInicioDto,
  CambioContrasenaDto,
  CodigoVerificacionDto,
  LoginDto,
} from './auth.schemas';
import { authService } from './auth.service';

export const controller = {
  async iniciarSesion(_req: Request, res: Response) {
    const dto: LoginDto = res.locals.validado.body;
    const inicio = await authService.iniciarSesion(dto);
    if (inicio.desafio) {
      res.cookie(COOKIE_DESAFIO, inicio.desafio, opcionesCookieDesafioNueva());
      res.json({ datos: AuthMapper.inicio(null) });
      return;
    }
    res.cookie(COOKIE_SESION, inicio.token, opcionesCookieNueva());
    res.json({ datos: AuthMapper.inicio(inicio.usuario) });
  },

  async verificarInicio(req: Request, res: Response) {
    const dto: CodigoVerificacionDto = res.locals.validado.body;
    const { usuario, token } = await authService.verificarInicio(req.cookies?.[COOKIE_DESAFIO], dto);
    res.cookie(COOKIE_SESION, token, opcionesCookieNueva());
    res.clearCookie(COOKIE_DESAFIO, opcionesCookieDesafio());
    res.json({ datos: AuthMapper.sesion(usuario) });
  },

  async enviarCodigoDeInicio(req: Request, res: Response) {
    const usuario = await authService.enviarCodigoDeInicio(req.cookies?.[COOKIE_DESAFIO]);
    res.json({ datos: AuthMapper.codigoEnviado(usuario) });
  },

  cerrarSesion(_req: Request, res: Response) {
    res.clearCookie(COOKIE_SESION, opcionesCookieSesion());
    res.clearCookie(COOKIE_DESAFIO, opcionesCookieDesafio());
    res.status(204).end();
  },

  sesionActual(_req: Request, res: Response) {
    res.json({ datos: AuthMapper.sesion(res.locals.usuario) });
  },

  perfil(_req: Request, res: Response) {
    res.json({ datos: AuthMapper.perfil(res.locals.usuario) });
  },

  async enviarCodigoDeContrasena(_req: Request, res: Response) {
    await authService.enviarCodigoDeContrasena(res.locals.usuario);
    res.json({ datos: AuthMapper.codigoEnviado(res.locals.usuario) });
  },

  async cambiarContrasena(_req: Request, res: Response) {
    const dto: CambioContrasenaDto = res.locals.validado.body;
    const { usuario, token } = await authService.cambiarContrasena(res.locals.usuario.id, dto);
    res.cookie(COOKIE_SESION, token, opcionesCookieNueva());
    res.json({ datos: AuthMapper.perfil(usuario) });
  },

  async iniciarAutenticador(_req: Request, res: Response) {
    const dto: AutenticadorInicioDto = res.locals.validado.body;
    const { qr, clave } = await authService.iniciarAutenticador(res.locals.usuario.id, dto);
    res.json({ datos: AuthMapper.claveAutenticador(qr, clave) });
  },

  async activarAutenticador(_req: Request, res: Response) {
    const dto: AutenticadorActivacionDto = res.locals.validado.body;
    res.json({ datos: AuthMapper.perfil(await authService.activarAutenticador(res.locals.usuario.id, dto)) });
  },

  async enviarCodigoDeAutenticador(_req: Request, res: Response) {
    await authService.enviarCodigoDeAutenticador(res.locals.usuario);
    res.json({ datos: AuthMapper.codigoEnviado(res.locals.usuario) });
  },

  async desactivarAutenticador(_req: Request, res: Response) {
    const dto: AutenticadorBajaDto = res.locals.validado.body;
    res.json({ datos: AuthMapper.perfil(await authService.desactivarAutenticador(res.locals.usuario.id, dto)) });
  },
};
