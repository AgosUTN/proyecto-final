import type { Request, Response } from 'express';
import { ToleranciaCompraMapper } from './tolerancias-compra.mapper';
import type { ToleranciaCompraEdicionDto } from './tolerancias-compra.schemas';
import { toleranciasCompraService as service } from './tolerancias-compra.service';

export const controller = {
  async obtener(_req: Request, res: Response) {
    res.json({ datos: ToleranciaCompraMapper.detalle(await service.obtener()) });
  },

  async actualizar(_req: Request, res: Response) {
    const dto: ToleranciaCompraEdicionDto = res.locals.validado.body;
    res.json({ datos: ToleranciaCompraMapper.detalle(await service.actualizar(dto)) });
  },
};
