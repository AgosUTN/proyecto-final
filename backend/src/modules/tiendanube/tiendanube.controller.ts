import type { Request, Response } from 'express';
import type { ProductoIdParamsDto, RetornoQueryDto } from './tiendanube.schemas';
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

export const controller = {
  async conexion(_req: Request, res: Response) {
    res.json({ datos: TiendanubeMapper.conexion(await service.conexion()) });
  },

  async vincular(_req: Request, res: Response) {
    res.json({ datos: service.iniciarVinculacion() });
  },

  async desvincular(_req: Request, res: Response) {
    await service.desvincular();
    res.json({ datos: TiendanubeMapper.conexion(null) });
  },

  async retorno(_req: Request, res: Response) {
    const { code, state }: RetornoQueryDto = res.locals.validado.query;
    res.redirect(302, service.direccionDeRetorno(await service.completarVinculacion(code, state)));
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
