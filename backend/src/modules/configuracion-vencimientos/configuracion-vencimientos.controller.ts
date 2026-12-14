import type { Request, Response } from 'express';
import { ConfiguracionVencimientosMapper } from './configuracion-vencimientos.mapper';
import type { ConfiguracionVencimientosEdicionDto } from './configuracion-vencimientos.schemas';
import { configuracionVencimientosService as service } from './configuracion-vencimientos.service';

export const controller = {
  async obtener(_req: Request, res: Response) {
    res.json({ datos: ConfiguracionVencimientosMapper.detalle(await service.obtener()) });
  },

  async actualizar(_req: Request, res: Response) {
    const dto: ConfiguracionVencimientosEdicionDto = res.locals.validado.body;
    res.json({ datos: ConfiguracionVencimientosMapper.detalle(await service.actualizar(dto)) });
  },
};
