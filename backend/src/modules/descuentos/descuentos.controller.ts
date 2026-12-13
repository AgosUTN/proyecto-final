import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { DescuentoMapper } from './descuentos.mapper';
import type {
  DescuentoAltaDto,
  DescuentoEdicionDto,
  DescuentoPaginaDto,
  LiquidacionAltaDto,
} from './descuentos.schemas';
import { descuentosService as service } from './descuentos.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: DescuentoPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(DescuentoMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: DescuentoMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: DescuentoAltaDto = res.locals.validado.body;
    res.status(201).json({ datos: DescuentoMapper.detalle(await service.crear(dto)) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: DescuentoEdicionDto = res.locals.validado.body;
    res.json({ datos: DescuentoMapper.detalle(await service.actualizar(id, dto)) });
  },

  async cancelar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: DescuentoMapper.detalle(await service.cancelar(id)) });
  },

  async liquidar(_req: Request, res: Response) {
    const dto: LiquidacionAltaDto = res.locals.validado.body;
    const descuentos = await service.liquidar(dto);
    res.status(201).json({ datos: descuentos.map(DescuentoMapper.fila) });
  },
};
