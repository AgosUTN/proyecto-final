import type { Request, Response } from 'express';
import { PoliticaDevolucionMapper } from './politica-devolucion.mapper';
import type { PoliticaDevolucionEdicionDto } from './politica-devolucion.schemas';
import { politicaDevolucionService as service } from './politica-devolucion.service';

export const controller = {
  async obtener(_req: Request, res: Response) {
    res.json({ datos: PoliticaDevolucionMapper.detalle(await service.obtener()) });
  },

  async actualizar(_req: Request, res: Response) {
    const dto: PoliticaDevolucionEdicionDto = res.locals.validado.body;
    res.json({ datos: PoliticaDevolucionMapper.detalle(await service.actualizar(dto)) });
  },
};
