import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import type { Devolucion } from './devolucion.entity';
import { DevolucionMapper } from './devoluciones.mapper';
import type {
  DevolucionPaginaDto,
  SolicitudDto,
  VentaDevolviblePaginaDto,
  VentaParamsDto,
} from './devoluciones.schemas';
import { devolucionesService as service } from './devoluciones.service';

/** Responde el detalle de la devolución que devuelve una acción. */
function accion(ejecutar: (id: number, body: never) => Promise<Devolucion>) {
  return async (_req: Request, res: Response) => {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: DevolucionMapper.detalle(await ejecutar(id, res.locals.validado.body as never)) });
  };
}

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: DevolucionPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map(DevolucionMapper.fila) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: DevolucionMapper.detalle(await service.obtener(id)) });
  },

  async ventas(_req: Request, res: Response) {
    const query: VentaDevolviblePaginaDto = res.locals.validado.query;
    const pagina = await service.ventasDevolvibles(query);
    res.json({ ...pagina, datos: pagina.datos.map(DevolucionMapper.ventaDevolvible) });
  },

  async venta(_req: Request, res: Response) {
    const { ventaId }: VentaParamsDto = res.locals.validado.params;
    res.json({ datos: DevolucionMapper.paraDevolver(await service.paraDevolver(ventaId)) });
  },

  async solicitar(_req: Request, res: Response) {
    const dto: SolicitudDto = res.locals.validado.body;
    const devoluciones = await service.solicitar(dto);
    res.status(201).json({ datos: devoluciones.map(DevolucionMapper.fila) });
  },

  evaluar: accion((id, dto) => service.evaluar(id, dto)),
  recibir: accion((id, dto) => service.recibir(id, dto)),
  rechazarEnRecepcion: accion((id, dto) => service.rechazarEnRecepcion(id, dto)),
  procesar: accion((id, dto) => service.procesar(id, dto)),
  reintegrar: accion((id, dto) => service.reintegrar(id, dto)),
  emitirNota: accion((id) => service.emitirNota(id)),
};
