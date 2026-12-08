import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { CondicionPagoMapper } from './condiciones-pago.mapper';
import type { CondicionPagoAltaDto, CondicionPagoEdicionDto, CondicionPagoPaginaDto } from './condiciones-pago.schemas';
import { condicionesPagoService as service } from './condiciones-pago.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: CondicionPagoPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(CondicionPagoMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: CondicionPagoMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: CondicionPagoAltaDto = res.locals.validado.body;
    res.status(201).json({ datos: CondicionPagoMapper.detalle(await service.crear(dto)) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: CondicionPagoEdicionDto = res.locals.validado.body;
    res.json({ datos: CondicionPagoMapper.detalle(await service.actualizar(id, dto)) });
  },
};
