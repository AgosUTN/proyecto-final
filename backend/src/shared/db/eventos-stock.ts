/**
 * Manejadores de los cambios de stock: lo que otros módulos hacen cuando cambia el stock disponible de una variante, sin
 * que stock los conozca. Cada módulo declara los suyos en su línea de `modules/index.ts` (`manejadoresStock`) y
 * `crearApp` los registra, igual que los manejadores de venta (`eventos-venta.ts`). Por ejemplo, la tienda online marca
 * el producto como pendiente de envío a Tiendanube.
 *
 * El servicio de stock los llama dentro de la transacción del movimiento: lo que escriban se confirma o se revierte con
 * él. No se comunican con servicios externos.
 */

export interface ManejadorStock {
  /** Módulo que lo declara; lo identifica en los logs. */
  modulo: string;
  /** Se ejecuta después de aplicar el movimiento, dentro de su transacción. */
  stockModificado(varianteIds: number[]): Promise<void>;
}

const registrados = new Set<ManejadorStock>();

/** Registra los manejadores de todos los módulos, sin duplicar los que ya estaban. */
export function registrarManejadoresDeStock(
  manejadores: readonly ManejadorStock[],
): void {
  for (const manejador of manejadores) registrados.add(manejador);
}

/** Avisa a los manejadores que cambió el stock de las variantes. Lo llama el servicio de stock. */
export async function notificarCambioDeStock(
  varianteIds: number[],
): Promise<void> {
  if (varianteIds.length === 0) return;
  for (const manejador of registrados)
    await manejador.stockModificado(varianteIds);
}
