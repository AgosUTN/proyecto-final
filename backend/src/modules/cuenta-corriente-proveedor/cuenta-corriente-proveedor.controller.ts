import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import { CuentaCorrienteProveedorMapper } from './cuenta-corriente-proveedor.mapper';
import { cuentaCorrienteProveedorService as service } from './cuenta-corriente-proveedor.service';

export const controller = {
  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: CuentaCorrienteProveedorMapper.detalle(await service.obtener(id)) });
  },
};
