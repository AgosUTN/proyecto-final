import { em } from '../../shared/db/orm';
import { ApiError } from '../../shared/http/api-error';
import { Categoria } from '../categorias/categoria.entity';
import { service as categoriasService } from '../categorias/categorias.service';
import { CategoriaTiendanube } from './publicacion-tiendanube.entity';
import type { AccesoTienda, CategoriaTienda } from './tiendanube';
import { tiendaOnline } from './tiendanube.cliente';
import { errorDeTiendanube, tiendanubeService } from './tiendanube.service';

/** Largo máximo del nombre y de la descripción de una categoría del sistema (`categorias.schemas.ts`). */
const LARGO_NOMBRE = 80;
const LARGO_DESCRIPCION = 255;
const DESCRIPCION_IMPORTADA = 'Categoría importada de Tiendanube.';

/** Nombre comparable: sin mayúsculas, tildes ni espacios repetidos, como compara la base de datos (RNS-CAT-13). */
export function nombreComparable(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Categorías de la tienda ordenadas de modo que cada una aparezca después de su categoría superior. */
function ordenarPorNivel(categorias: CategoriaTienda[]): CategoriaTienda[] {
  const porId = new Map(categorias.map((categoria) => [categoria.id, categoria]));
  const nivel = (categoria: CategoriaTienda, visitadas = new Set<string>()): number => {
    if (!categoria.padreId || visitadas.has(categoria.id)) return 0;
    const padre = porId.get(categoria.padreId);
    visitadas.add(categoria.id);
    return padre ? nivel(padre, visitadas) + 1 : 0;
  };
  return [...categorias].sort((a, b) => nivel(a) - nivel(b));
}

export interface ResultadoImportacion {
  creadas: number;
  vinculadas: number;
  omitidas: { nombre: string; motivo: string }[];
}

/**
 * Busca en la tienda una categoría con el mismo nombre y la misma categoría superior que la del sistema, para vincularla
 * en lugar de crear otra igual. `categorias` se consulta una sola vez por publicación.
 */
export async function categoriaExistenteEnTienda(
  acceso: AccesoTienda,
  nombre: string,
  padreId: string | null,
  categorias: { lista?: CategoriaTienda[] },
): Promise<string | null> {
  categorias.lista ??= await tiendaOnline.listarCategorias(acceso);
  const buscado = nombreComparable(nombre);
  return (
    categorias.lista.find(
      (categoria) => categoria.padreId === padreId && nombreComparable(categoria.nombre) === buscado,
    )?.id ?? null
  );
}

export const categoriasTiendaService = {
  /**
   * Importa las categorías de la tienda (decisiones de implementación, `PUBLICACION_TIENDANUBE`). Cada una se vincula
   * con la categoría del sistema que tiene su nombre bajo la misma categoría superior o, si no existe, se crea con las
   * reglas de las categorías (RNS-CAT). Las que esas reglas impiden crear se informan con su motivo.
   */
  async importar(): Promise<ResultadoImportacion> {
    const { acceso } = await tiendanubeService.acceso();
    let categorias: CategoriaTienda[];
    try {
      categorias = await tiendaOnline.listarCategorias(acceso);
    } catch (error) {
      throw errorDeTiendanube(error);
    }

    const resultado: ResultadoImportacion = { creadas: 0, vinculadas: 0, omitidas: [] };
    const enSistema = new Map<string, Categoria>();
    for (const vinculo of await em().find(CategoriaTiendanube, {}, { populate: ['categoria'] })) {
      enSistema.set(vinculo.idExterno, vinculo.categoria);
    }

    for (const categoria of ordenarPorNivel(categorias)) {
      if (enSistema.has(categoria.id)) continue;
      const nombre = categoria.nombre.replace(/\s+/g, ' ').trim();
      const padre = categoria.padreId ? enSistema.get(categoria.padreId) : null;
      if (padre === undefined) {
        resultado.omitidas.push({ nombre, motivo: 'La categoría superior no se importó.' });
        continue;
      }
      if (!nombre || nombre.length > LARGO_NOMBRE) {
        resultado.omitidas.push({ nombre, motivo: `El nombre supera los ${LARGO_NOMBRE} caracteres o está vacío.` });
        continue;
      }

      const existente = await em().findOne(Categoria, { nombre, padre }, { populate: ['padre'] });
      if (existente) {
        const vinculada = await em().findOne(CategoriaTiendanube, { categoria: existente });
        if (vinculada) {
          resultado.omitidas.push({
            nombre,
            motivo: 'La categoría del sistema con ese nombre ya está vinculada con otra categoría de Tiendanube.',
          });
          continue;
        }
        em().create(CategoriaTiendanube, { categoria: existente, idExterno: categoria.id });
        await em().flush();
        enSistema.set(categoria.id, existente);
        resultado.vinculadas++;
        continue;
      }

      try {
        const creada = await categoriasService.crear({
          nombre,
          descripcion: (categoria.descripcion || DESCRIPCION_IMPORTADA).slice(0, LARGO_DESCRIPCION),
          padreId: padre?.id ?? null,
        });
        em().create(CategoriaTiendanube, { categoria: creada, idExterno: categoria.id });
        await em().flush();
        enSistema.set(categoria.id, creada);
        resultado.creadas++;
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        resultado.omitidas.push({ nombre, motivo: error.message });
      }
    }
    return resultado;
  },
};
