/**
 * Manejadores de los cambios de un pedido: lo que otros módulos hacen cuando un pedido se prepara, se despacha o se
 * entrega, sin que pedidos los conozca. Cada módulo declara los suyos en su línea de `modules/index.ts`
 * (`manejadoresPedido`) y `crearApp` los registra, igual que los manejadores de stock (`eventos-stock.ts`). Por ejemplo,
 * la tienda online deja pendiente el aviso del envío a Tiendanube.
 *
 * El servicio de pedidos los llama dentro de la transacción del cambio: lo que escriban se confirma o se revierte con
 * él. No se comunican con servicios externos.
 */

/**
 * Cambios que se informan. `SEGUIMIENTO`: el código de seguimiento cambió después del despacho. `REINTENTO`: el pedido
 * no entregado salió de nuevo.
 */
export type EventoPedido = 'PREPARADO' | 'DESPACHADO' | 'SEGUIMIENTO' | 'NO_ENTREGADO' | 'REINTENTO' | 'ENTREGADO';

export interface ManejadorPedido {
  /** Módulo que lo declara; lo identifica en los logs. */
  modulo: string;
  /** Se ejecuta después de aplicar el cambio, dentro de su transacción. */
  pedidoModificado(evento: EventoPedido, pedidoId: number): Promise<void>;
}

const registrados = new Set<ManejadorPedido>();

/** Registra los manejadores de todos los módulos, sin duplicar los que ya estaban. */
export function registrarManejadoresDePedido(manejadores: readonly ManejadorPedido[]): void {
  for (const manejador of manejadores) registrados.add(manejador);
}

/** Avisa a los manejadores que el pedido cambió. Lo llama el servicio de pedidos. */
export async function notificarEventoDePedido(evento: EventoPedido, pedidoId: number): Promise<void> {
  for (const manejador of registrados) await manejador.pedidoModificado(evento, pedidoId);
}
