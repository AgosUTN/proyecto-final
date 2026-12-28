import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { HistorialMapper, ProductoMapper } from './productos.mapper';
import type {
  ArchivoFotoParamsDto,
  FotoParamsDto,
  OrdenFotosDto,
  ProductoAltaDto,
  ProductoCambioCategoriaDto,
  ProductoEdicionDto,
  ProductoSeleccionDto,
  ProductoPaginaDto,
  RegistroVigenciaDto,
  VarianteParamsDto,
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

  async activar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ProductoMapper.detalle(await service.activar(id)) });
  },

  async agregarFoto(req: Request, res: Response) {
    const { id, varianteId }: VarianteParamsDto = res.locals.validado.params;
    res.status(201).json({ datos: ProductoMapper.detalle(await service.agregarFoto(id, varianteId, req.body)) });
  },

  async ordenarFotos(_req: Request, res: Response) {
    const { id, varianteId }: VarianteParamsDto = res.locals.validado.params;
    const { ids }: OrdenFotosDto = res.locals.validado.body;
    res.json({ datos: ProductoMapper.detalle(await service.ordenarFotos(id, varianteId, ids)) });
  },

  async eliminarFoto(_req: Request, res: Response) {
    const { id, fotoId }: FotoParamsDto = res.locals.validado.params;
    res.json({ datos: ProductoMapper.detalle(await service.eliminarFoto(id, fotoId)) });
  },

  async archivoDeFoto(_req: Request, res: Response) {
    const { fotoId }: ArchivoFotoParamsDto = res.locals.validado.params;
    const archivo = await service.archivoDeFoto(fotoId);
    // El archivo de una foto no cambia: si se reemplaza, la foto nueva tiene otro id
    res.set('Cache-Control', 'private, max-age=86400').type(archivo.tipo).send(archivo.contenido);
  },

  async historial(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const { precios, costos } = await service.historial(id);
    res.json({ datos: HistorialMapper(precios, costos) });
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
