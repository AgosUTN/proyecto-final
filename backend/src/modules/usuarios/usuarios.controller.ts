import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { UsuarioMapper } from './usuarios.mapper';
import type {
  RestablecerContrasenaDto,
  UsuarioAltaDto,
  UsuarioEdicionDto,
  UsuarioPaginaDto,
} from './usuarios.schemas';
import { usuariosService as service } from './usuarios.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: UsuarioPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(UsuarioMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: UsuarioMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: UsuarioAltaDto = res.locals.validado.body;
    const usuario = await service.crear(dto);
    res.status(201).json({ datos: UsuarioMapper.detalle(usuario) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: UsuarioEdicionDto = res.locals.validado.body;
    res.json({ datos: UsuarioMapper.detalle(await service.actualizar(id, dto)) });
  },

  async eliminar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: { baja: await service.eliminar(id, res.locals.usuario.id) } });
  },

  async reactivar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: UsuarioMapper.detalle(await service.reactivar(id)) });
  },

  async restablecerContrasena(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: RestablecerContrasenaDto = res.locals.validado.body;
    res.json({ datos: UsuarioMapper.detalle(await service.restablecerContrasena(id, dto)) });
  },

  async desactivarAutenticador(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: UsuarioMapper.detalle(await service.desactivarAutenticador(id)) });
  },
};
