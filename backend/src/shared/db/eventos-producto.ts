import { RequestContext } from "@mikro-orm/core";
import { logger } from "../logger";
import { emAparte } from "./orm";

/**
 * Manejadores de los cambios de un producto: lo que otros módulos hacen cuando un producto se activa, se desactiva, se
 * elimina o se modifica, sin que productos los conozca. Cada módulo declara los suyos en su línea de
 * `modules/index.ts` (`manejadoresProducto`) y `crearApp` los registra, igual que los manejadores de venta
 * (`eventos-venta.ts`). Por ejemplo, la tienda online oculta en Tiendanube el producto desactivado.
 *
 * A diferencia de los de venta, sus tareas se ejecutan después de confirmar el cambio y en segundo plano: suelen
 * comunicarse con servicios externos, que no se consultan con una transacción abierta (convenciones, sección 7.12), y
 * una falla no revierte el cambio del producto.
 */

/**
 * `DESACTIVADO` incluye la baja lógica; `ELIMINADO`, la baja física. `MODIFICADO`: cambiaron los datos, las variantes,
 * las fotos, la categoría o el precio del producto.
 */
export type EventoProducto =
  "ACTIVADO" | "DESACTIVADO" | "ELIMINADO" | "MODIFICADO";

/** Tarea que se ejecuta después de confirmar el cambio, con su propio EntityManager. */
export type TareaProducto = () => Promise<void>;

export interface ManejadorProducto {
  /** Módulo que lo declara; lo identifica en los logs. */
  modulo: string;
  /**
   * Se ejecuta antes del cambio: lee lo que necesita (por ejemplo, lo que se pierde con la baja física) y devuelve la
   * tarea que se ejecuta después de confirmarlo, o `null` si no hay nada que hacer. No escribe.
   */
  preparar(
    evento: EventoProducto,
    productoIds: number[],
  ): Promise<TareaProducto | null>;
}

const registrados = new Set<ManejadorProducto>();
const enCurso = new Set<Promise<void>>();

/** Registra los manejadores de todos los módulos, sin duplicar los que ya estaban. */
export function registrarManejadoresDeProducto(
  manejadores: readonly ManejadorProducto[],
): void {
  for (const manejador of manejadores) registrados.add(manejador);
}

/** Prepara las tareas de los manejadores del evento. Lo llama el servicio de productos antes del cambio. */
export async function prepararEventoDeProducto(
  evento: EventoProducto,
  productoIds: number[],
): Promise<{ modulo: string; tarea: TareaProducto }[]> {
  if (productoIds.length === 0) return [];
  const tareas: { modulo: string; tarea: TareaProducto }[] = [];
  for (const manejador of registrados) {
    const tarea = await manejador.preparar(evento, productoIds);
    if (tarea) tareas.push({ modulo: manejador.modulo, tarea });
  }
  return tareas;
}

/**
 * Ejecuta las tareas en segundo plano, cada una con un EntityManager propio. Lo llama el servicio de productos después
 * de confirmar el cambio. Una falla se registra en el log y no afecta al producto.
 */
export function ejecutarTareasDeProducto(
  tareas: { modulo: string; tarea: TareaProducto }[],
): void {
  for (const { modulo, tarea } of tareas) {
    const ejecucion = RequestContext.create(emAparte(), tarea)
      .catch((error: unknown) =>
        logger.error(
          { err: error, modulo },
          "Falló una tarea posterior al cambio de un producto",
        ),
      )
      .finally(() => enCurso.delete(ejecucion));
    enCurso.add(ejecucion);
  }
}

/** Espera a que terminen las tareas en curso. Lo usan los tests. */
export async function esperarTareasDeProducto(): Promise<void> {
  while (enCurso.size > 0) await Promise.all([...enCurso]);
}
