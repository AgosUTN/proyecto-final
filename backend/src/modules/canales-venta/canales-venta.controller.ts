import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { CanalVentaMapper } from './canales-venta.mapper';
import type { CanalVentaEdicionDto, CanalVentaPaginaDto } from './canales-venta.schemas';
import { canalesVentaService as service } from './canales-venta.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: CanalVentaPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(CanalVentaMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: CanalVentaMapper.detalle(await service.obtener(id)) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: CanalVentaEdicionDto = res.locals.validado.body;
    res.json({ datos: CanalVentaMapper.detalle(await service.actualizar(id, dto)) });
  },
};
