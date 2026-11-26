import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { RolMapper } from './roles.mapper';
import type { RolAltaDto, RolEdicionDto, RolPaginaDto } from './roles.schemas';
import { rolesService as service } from './roles.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: RolPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(RolMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: RolMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: RolAltaDto = res.locals.validado.body;
    const rol = await service.crear(dto);
    res.status(201).json({ datos: RolMapper.detalle(rol) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: RolEdicionDto = res.locals.validado.body;
    res.json({ datos: RolMapper.detalle(await service.actualizar(id, dto)) });
  },

  async eliminar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: { baja: await service.eliminar(id) } });
  },

  async reactivar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: RolMapper.detalle(await service.reactivar(id)) });
  },
};
