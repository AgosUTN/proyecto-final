import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import type { Venta } from './venta.entity';
import { CANALES_DE_VENTA_MANUAL } from './ventas.schemas';

/** Canales en los que cada venta decide si lleva pedido: la registra un vendedor o ingresa desde la tienda online. */
const CANALES_CON_ENTREGA_POR_VENTA: readonly NombreCanalVenta[] = [
  ...CANALES_DE_VENTA_MANUAL,
  NombreCanalVenta.ECOMMERCE_PROPIO,
];

/**
 * Si la venta lleva pedido (decisiones de implementación, VENTA). En mostrador, redes sociales y la tienda online lo
 * decide cada venta: lleva pedido la que tiene sus datos de entrega (CUU12.1); la compra de la tienda que se retira en
 * el local no los tiene. En las demás lo indica `requiere_envio` de su canal (RNS-CAN-01).
 */
export function llevaPedido(venta: Venta): boolean {
  return CANALES_CON_ENTREGA_POR_VENTA.includes(venta.canal.nombre)
    ? !!venta.nombreDestinatario
    : venta.canal.requiereEnvio;
}

/**
 * Si la venta se entrega en el mismo acto en que se completa (RNS-VENTA-05): no lleva pedido ni es una compra de la tienda
 * online que se retira en el local. Esta queda COMPLETADA hasta que se registra el retiro (decisiones de implementación,
 * VENTA).
 */
export function seEntregaAlCompletarse(venta: Venta): boolean {
  return !llevaPedido(venta) && venta.canal.nombre !== NombreCanalVenta.ECOMMERCE_PROPIO;
}
