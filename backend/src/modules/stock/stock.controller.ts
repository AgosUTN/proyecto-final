import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { MovimientoStockMapper, StockMapper } from './stock.mapper';
import type { AjusteStockDto, MovimientoPaginaDto, StockPaginaDto } from './stock.schemas';
import { stockService as service } from './stock.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: StockPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(StockMapper.fila) });
  },

  async resumen(_req: Request, res: Response) {
    res.json({ datos: await service.resumen() });
  },

  async movimientos(_req: Request, res: Response) {
    const query: MovimientoPaginaDto = res.locals.validado.query;
    const pagina = await service.movimientos(query);
    res.json({ ...pagina, datos: pagina.datos.map(MovimientoStockMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: StockMapper.detalle(await service.obtener(id)) });
  },

  async ajustar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: AjusteStockDto = res.locals.validado.body;
    res.json({ datos: StockMapper.detalle(await service.ajustar(id, dto)) });
  },
};
