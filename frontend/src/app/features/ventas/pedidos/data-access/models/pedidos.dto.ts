import { components } from '@core/http/generated/api';

export type PedidoFilaDto = components['schemas']['PedidoFila'];
export type PedidoDetalleDto = components['schemas']['PedidoDetalle'];
export type LineaPedidoDto = components['schemas']['LineaPedido'];
export type BultoDto = components['schemas']['Bulto'];
export type BultoAltaDto = components['schemas']['BultoAlta'];
export type BultoPropuestoDto = components['schemas']['BultoPropuesto'];
export type PedidoEdicionDto = components['schemas']['PedidoEdicion'];
export type DespachoDto = components['schemas']['DespachoPedido'];
/** Compra de la tienda online del pedido, con el seguimiento de su entrega (contrato: `CompraTiendanube`). */
export type CompraTiendaDto = components['schemas']['CompraTiendanube'];
