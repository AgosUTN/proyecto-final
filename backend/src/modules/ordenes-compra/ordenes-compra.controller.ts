import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { OrdenCompraMapper, VarianteElegibleMapper } from './ordenes-compra.mapper';
import type {
  CierreConFaltanteDto,
  OrdenCompraAltaDto,
  OrdenCompraPaginaDto,
  VarianteElegiblePaginaDto,
} from './ordenes-compra.schemas';
import { ordenesCompraService as service } from './ordenes-compra.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: OrdenCompraPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(OrdenCompraMapper.fila) });
  },

  async variantesElegibles(_req: Request, res: Response) {
    const query: VarianteElegiblePaginaDto = res.locals.validado.query;
    const pagina = await service.variantesElegibles(query);
    res.json({ ...pagina, datos: pagina.datos.map(VarianteElegibleMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: OrdenCompraMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: OrdenCompraAltaDto = res.locals.validado.body;
    res.status(201).json({ datos: OrdenCompraMapper.detalle(await service.crear(dto)) });
  },

  async cancelar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: OrdenCompraMapper.detalle(await service.cancelar(id)) });
  },

  async cerrarConFaltante(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: CierreConFaltanteDto = res.locals.validado.body;
    res.json({ datos: OrdenCompraMapper.detalle(await service.cerrarConFaltante(id, dto)) });
  },
};
