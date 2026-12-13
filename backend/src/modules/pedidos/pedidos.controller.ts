import type { Request, Response } from 'express';
import type { IdParamsDto } from '../../shared/http/validar';
import type { Pedido } from './pedido.entity';
import { PedidoMapper } from './pedidos.mapper';
import type { BultosDto, DespachoDto, PedidoEdicionDto, PedidoPaginaDto } from './pedidos.schemas';
import { pedidosService as service } from './pedidos.service';

/** Responde el detalle del pedido que devuelve una acción. */
function accion(ejecutar: (id: number, body: never) => Promise<Pedido>) {
  return async (_req: Request, res: Response) => {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: PedidoMapper.detalle(await ejecutar(id, res.locals.validado.body as never)) });
  };
}

export const controller = {
  async listar(_req: Request, res: Response) {
    const query: PedidoPaginaDto = res.locals.validado.query;
    const pagina = await service.listar(query);
    res.json({ ...pagina, datos: pagina.datos.map((p) => PedidoMapper.fila(p)) });
  },

  async obtener(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: PedidoMapper.detalle(await service.obtener(id)) });
  },

  async bultoPropuesto(_req: Request, res: Response) {
    const { id }: IdParamsDto = res.locals.validado.params;
    res.json({ datos: PedidoMapper.bultoPropuesto(await service.bultoPropuesto(id)) });
  },

  actualizar: accion((id, dto: PedidoEdicionDto) => service.actualizar(id, dto)),
  reemplazarBultos: accion((id, dto: BultosDto) => service.reemplazarBultos(id, dto)),
  preparar: accion((id) => service.preparar(id)),
  despachar: accion((id, dto: DespachoDto) => service.despachar(id, dto)),
  entregar: accion((id) => service.entregar(id)),
  noEntregado: accion((id) => service.noEntregado(id)),
  reintentar: accion((id) => service.reintentar(id)),
};
