import type { Request, Response } from 'express';
import type {
  AplicacionTiendanubeDto,
  ProductoIdParamsDto,
  PublicacionesQueryDto,
  RetornoQueryDto,
} from './tiendanube.schemas';
import { categoriasTiendaService } from './tiendanube.categorias';
import { TiendanubeMapper } from './tiendanube.mapper';
import { publicacionService } from './tiendanube.publicacion';
import { tiendanubeService as service } from './tiendanube.service';

async function publicacionDto(productoId: number) {
  const [publicacion, avisos] = await Promise.all([
    publicacionService.obtener(productoId),
    publicacionService.avisos(productoId),
  ]);
  return TiendanubeMapper.publicacion(productoId, publicacion, avisos);
}

async function conexionDto() {
  const [conexion, aplicacion] = await Promise.all([service.conexion(), service.aplicacion()]);
  return TiendanubeMapper.conexion(conexion, aplicacion);
}

export const controller = {
  async conexion(_req: Request, res: Response) {
    res.json({ datos: await conexionDto() });
  },

  async guardarAplicacion(_req: Request, res: Response) {
    const dto: AplicacionTiendanubeDto = res.locals.validado.body;
    await service.guardarAplicacion(dto);
    res.json({ datos: await conexionDto() });
  },

  async vincular(_req: Request, res: Response) {
    res.json({ datos: await service.iniciarVinculacion() });
  },

  async desvincular(_req: Request, res: Response) {
    await service.desvincular();
    res.json({ datos: await conexionDto() });
  },

  async importarCategorias(_req: Request, res: Response) {
    res.json({ datos: await categoriasTiendaService.importar() });
  },

  async retorno(_req: Request, res: Response) {
    const { code, state }: RetornoQueryDto = res.locals.validado.query;
    res.redirect(302, service.direccionDeRetorno(await service.completarVinculacion(code, state)));
  },

  async publicaciones(_req: Request, res: Response) {
    const { ids }: PublicacionesQueryDto = res.locals.validado.query;
    res.json({ datos: (await publicacionService.listar(ids)).map(TiendanubeMapper.resumen) });
  },

  async publicacion(_req: Request, res: Response) {
    const { id }: ProductoIdParamsDto = res.locals.validado.params;
    res.json({ datos: await publicacionDto(id) });
  },

  async publicar(_req: Request, res: Response) {
    const { id }: ProductoIdParamsDto = res.locals.validado.params;
    await publicacionService.publicar(id);
    res.json({ datos: await publicacionDto(id) });
  },
};
