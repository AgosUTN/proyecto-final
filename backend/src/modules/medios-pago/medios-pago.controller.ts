import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { MedioPagoMapper } from './medios-pago.mapper';
import type { MedioPagoEdicionDto, MedioPagoPaginaDto } from './medios-pago.schemas';
import { mediosPagoService as service } from './medios-pago.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: MedioPagoPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(MedioPagoMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: MedioPagoMapper.detalle(await service.obtener(id)) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: MedioPagoEdicionDto = res.locals.validado.body;
    res.json({ datos: MedioPagoMapper.detalle(await service.actualizar(id, dto)) });
  },
};
