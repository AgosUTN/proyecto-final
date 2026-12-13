import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { CompromisoPagoMapper } from './compromisos-pago.mapper';
import type { CompromisoPagoPaginaDto, ReclamoAltaDto } from './compromisos-pago.schemas';
import { compromisosPagoService as service } from './compromisos-pago.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: CompromisoPagoPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(CompromisoPagoMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: CompromisoPagoMapper.detalle(await service.obtener(id)) });
  },

  async abrirReclamo(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: ReclamoAltaDto = res.locals.validado.body;
    res.json({ datos: CompromisoPagoMapper.detalle(await service.abrirReclamo(id, dto)) });
  },

  async resolverReclamo(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: CompromisoPagoMapper.detalle(await service.resolverReclamo(id)) });
  },
};
