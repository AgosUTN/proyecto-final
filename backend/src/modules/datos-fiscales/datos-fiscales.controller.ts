import type { Request, Response } from 'express';
import { DatosFiscalesMapper } from './datos-fiscales.mapper';
import type { DatosFiscalesEdicionDto } from './datos-fiscales.schemas';
import { datosFiscalesService as service } from './datos-fiscales.service';

export const controller = {
  async obtener(_req: Request, res: Response) {
    res.json({ datos: DatosFiscalesMapper.detalle(await service.obtener()) });
  },

  async actualizar(_req: Request, res: Response) {
    const dto: DatosFiscalesEdicionDto = res.locals.validado.body;
    res.json({ datos: DatosFiscalesMapper.detalle(await service.actualizar(dto)) });
  },
};
