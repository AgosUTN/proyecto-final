import { em } from '../../shared/db/orm';
import type { Almacen } from './almacen';
import { Archivo } from './archivo.entity';

/** Id numérico de una clave de este almacenamiento; `null` si no tiene ese formato. */
function idDeClave(clave: string): number | null {
  const id = Number(clave);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * Almacenamiento en la base de datos (`ALMACENAMIENTO_ARCHIVOS=base-de-datos`): cada archivo es una fila de `archivo`
 * y su clave es el id. Usa el EntityManager en curso, así que el alta y la baja participan de la transacción de quien
 * lo llama. Los archivos se sirven a través de la API: no tienen dirección pública.
 */
export const almacenBaseDeDatos: Almacen = {
  async guardar(contenido, tipo) {
    const archivo = em().create(Archivo, { contenido, tipo, tamanio: contenido.length });
    await em().flush();
    return { clave: String(archivo.id), urlPublica: null };
  },

  async obtener(clave) {
    const id = idDeClave(clave);
    if (id === null) return null;
    const archivo = await em().findOne(Archivo, id, { populate: ['contenido'] });
    return archivo ? { contenido: Buffer.from(archivo.contenido), tipo: archivo.tipo } : null;
  },

  async eliminar(clave) {
    const id = idDeClave(clave);
    if (id !== null) await em().nativeDelete(Archivo, { id });
  },
};
