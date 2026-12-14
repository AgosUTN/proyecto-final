/**
 * Manejadores de los eventos de una venta: lo que otros módulos hacen cuando una venta se completa, se edita o se
 * cancela, sin que ventas los conozca. Cada módulo declara los suyos en su línea de `modules/index.ts` (`manejadoresVenta`) y
 * `crearApp` los registra, igual que los verificadores de uso (`shared/db/uso.ts`). Por ejemplo, pedidos crea el pedido
 * de una venta completada y lo cancela si la venta se cancela.
 */

export type EventoVenta = 'COMPLETADA' | 'EDITADA' | 'CANCELADA';

export interface ManejadorVenta {
  evento: EventoVenta;
  /** Módulo que lo declara; lo identifica en los logs y en los tests. */
  modulo: string;
  /**
   * Se ejecuta dentro de la transacción de la venta: `em()` devuelve su EntityManager y lo que escriba se confirma o se
   * revierte con ella. Si lanza un error, la operación sobre la venta no se realiza (por ejemplo, un pedido ya
   * despachado impide la cancelación, RNS-VENTA-16).
   */
  manejar(ventaId: number): Promise<void>;
}

const registrados = new Set<ManejadorVenta>();

/** Registra un manejador. Devuelve la función que lo quita (la usan los tests). */
export function registrarManejadorDeVenta(manejador: ManejadorVenta): () => void {
  registrados.add(manejador);
  return () => registrados.delete(manejador);
}

/** Registra los manejadores de todos los módulos, sin duplicar los que ya estaban. */
export function registrarManejadoresDeVenta(manejadores: readonly ManejadorVenta[]): void {
  for (const manejador of manejadores) registrados.add(manejador);
}

/** Ejecuta, en orden de registro, los manejadores del evento. Lo llama el servicio de ventas. */
export async function notificarEventoDeVenta(evento: EventoVenta, ventaId: number): Promise<void> {
  for (const manejador of registrados) {
    if (manejador.evento === evento) await manejador.manejar(ventaId);
  }
}
