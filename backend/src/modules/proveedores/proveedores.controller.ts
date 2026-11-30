import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { ProveedorMapper } from './proveedores.mapper';
import type { ProveedorAltaDto, ProveedorEdicionDto, ProveedorPaginaDto } from './proveedores.schemas';
import { proveedoresService as service } from './proveedores.service';

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: ProveedorPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(ProveedorMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ProveedorMapper.detalle(await service.obtener(id)) });
  },

  async crear(_req: Request, res: Response) {
    const dto: ProveedorAltaDto = res.locals.validado.body;
    const proveedor = await service.crear(dto);
    res.status(201).json({ datos: ProveedorMapper.detalle(proveedor) });
  },

  async actualizar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    const dto: ProveedorEdicionDto = res.locals.validado.body;
    res.json({ datos: ProveedorMapper.detalle(await service.actualizar(id, dto)) });
  },

  async eliminar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: { baja: await service.eliminar(id) } });
  },

  async reactivar(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: ProveedorMapper.detalle(await service.reactivar(id)) });
  },
};
