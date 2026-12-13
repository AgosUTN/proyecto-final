import { AsyncLocalStorage } from 'node:async_hooks';

const almacen = new AsyncLocalStorage<true>();

/**
 * Edición de una venta en curso. Las ventas no se auditan, salvo lo que modifica su edición (decisiones de
 * implementación, OBJETO_AUDITORIA): las entidades de la venta consultan este contexto para saber si se auditan.
 */
export const contextoEdicion = {
  ejecutar<T>(fn: () => Promise<T>): Promise<T> {
    return almacen.run(true, fn);
  },

  enCurso(): boolean {
    return almacen.getStore() === true;
  },
};
