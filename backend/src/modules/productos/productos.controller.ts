import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { ProductoMapper } from './productos.mapper';
import type {
  ProductoAltaDto,
  ProductoCambioCategoriaDto,
  ProductoEdicionDto,
  ProductoSeleccionDto,
  ProductoPaginaDto,
  RegistroVigenciaDto,
} from './productos.schemas';
import { productosService as service } from './productos.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: ProductoPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(ProductoMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ProductoMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: ProductoAltaDto = res.locals.validado.body;
    const producto = await service.crear(dto);
    res.status(201).json({ datos: ProductoMapper.detalle(producto) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: ProductoEdicionDto = res.locals.validado.body;
    res.json({ datos: ProductoMapper.detalle(await service.actualizar(id, dto)) });
  },

  async eliminar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: { baja: await service.eliminar(id) } });
  },

  async cambiarCategoria(_req: Request, res: Response) {
    const dto: ProductoCambioCategoriaDto = res.locals.validado.body;
    res.json({ datos: { actualizados: await service.cambiarCategoria(dto) } });
  },

  async desactivar(_req: Request, res: Response) {
    const { ids }: ProductoSeleccionDto = res.locals.validado.body;
    res.json({ datos: { actualizados: await service.desactivar(ids) } });
  },

  async registrarPrecio(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: RegistroVigenciaDto = res.locals.validado.body;
    res.json({ datos: ProductoMapper.detalle(await service.registrarPrecio(id, dto)) });
  },

  async registrarCosto(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: RegistroVigenciaDto = res.locals.validado.body;
    res.json({ datos: ProductoMapper.detalle(await service.registrarCosto(id, dto)) });
  },
};
