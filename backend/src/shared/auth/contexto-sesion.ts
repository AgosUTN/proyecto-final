import { AsyncLocalStorage } from 'node:async_hooks';

interface Sesion {
  usuarioId: number;
}

const almacen = new AsyncLocalStorage<Sesion>();

/**
 * Usuario de la sesión en curso, disponible fuera de Express (por ejemplo, en los subscribers de MikroORM). Lo fija
 * `autenticar` para el resto de la request. Fuera de una request autenticada (inicio de sesión, arranque del servidor)
 * no hay usuario.
 */
export const contextoSesion = {
  /** Ejecuta `fn` con el usuario indicado como usuario de la sesión. */
  ejecutar<T>(usuarioId: number, fn: () => T): T {
    return almacen.run({ usuarioId }, fn);
  },

  /**
   * Ejecuta `fn` fuera de la sesión en curso: lo que registre es automático, sin usuario. Lo usa la importación de las
   * compras de la tienda online, aunque la solicite un usuario.
   */
  sinSesion<T>(fn: () => T): T {
    return almacen.exit(fn);
  },

  /** Identificador del usuario de la sesión, o `null` si no hay sesión. */
  usuarioId(): number | null {
    return almacen.getStore()?.usuarioId ?? null;
  },
};
