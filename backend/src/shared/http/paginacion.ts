import type { EntityManager, EntityName, FilterQuery, FindOptions, QueryOrderMap } from '@mikro-orm/mysql';
import { z, type ZodRawShape } from 'zod';

/**
 * Filtro de baja lógica para los listados de maestros (convenciones, secciones 3.3 y 7.2). Se suma a los `filtros` de
 * `esquemaPagina`; con él, `paginar` oculta los registros inactivos salvo con `incluirInactivos=true`.
 */
export const filtroInactivos = {
  incluirInactivos: z.stringbool().default(false),
};

/**
 * Esquema Zod de los parámetros de un listado: página, tamaño, orden (solo columnas de la lista blanca), dirección,
 * búsqueda libre y los filtros propios del módulo.
 */
export function esquemaPagina<const O extends readonly [string, ...string[]], F extends ZodRawShape = {}>(opciones: {
  ordenables: O;
  filtros?: F;
}) {
  return z.object({
    pagina: z.coerce.number().int().min(1).default(1),
    tamanio: z.coerce.number().int().min(1).max(100).default(25),
    orden: z.enum(opciones.ordenables).default(opciones.ordenables[0] as O[number]),
    direccion: z.enum(['asc', 'desc']).default('asc'),
    q: z.string().trim().max(100).optional(),
    ...(opciones.filtros ?? ({} as F)),
  });
}

/** Parámetros comunes que `paginar` interpreta. Los filtros propios los traduce el servicio a `where`. */
export interface ConsultaPagina {
  pagina: number;
  tamanio: number;
  orden: string;
  direccion: 'asc' | 'desc';
  q?: string;
  incluirInactivos?: boolean;
}

export interface Pagina<T> {
  datos: T[];
  total: number;
  pagina: number;
  tamanio: number;
}

export interface OpcionesPaginar<T extends object, P extends string> {
  /** Columnas donde se busca el texto de `q`. */
  buscarEn?: string[];
  /** Condiciones propias del módulo (por ejemplo, sus filtros). */
  where?: FilterQuery<T>;
  populate?: FindOptions<T, P>['populate'];
  /**
   * Orden de las claves que no son columnas propias de la entidad: cada clave de `ordenables` se traduce a su `orderBy`
   * (por ejemplo, `producto` → `{ producto: { nombre: 'asc' } }`). Las claves sin traducción se ordenan por su columna.
   */
  ordenes?: Record<string, (direccion: 'asc' | 'desc') => Record<string, unknown>>;
}

/** Escapa los comodines de LIKE para que `q` se busque como texto literal. */
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (caracter) => `\\${caracter}`);
}

/**
 * Página de una lista ya filtrada y ordenada en memoria, para los listados que dependen de cantidades derivadas que la
 * base no calcula.
 */
export function paginarLista<T>(lista: readonly T[], query: Pick<ConsultaPagina, 'pagina' | 'tamanio'>): Pagina<T> {
  const desde = (query.pagina - 1) * query.tamanio;
  return {
    datos: lista.slice(desde, desde + query.tamanio),
    total: lista.length,
    pagina: query.pagina,
    tamanio: query.tamanio,
  };
}

/** Ejecuta un listado paginado y devuelve `{ datos, total, pagina, tamanio }`. */
export async function paginar<T extends object, P extends string = never>(
  em: EntityManager,
  entidad: EntityName<T>,
  query: ConsultaPagina,
  opciones: OpcionesPaginar<T, P> = {},
): Promise<Pagina<T>> {
  const condiciones: Record<string, unknown>[] = [];
  if (opciones.where) condiciones.push(opciones.where as Record<string, unknown>);
  if (query.incluirInactivos === false) condiciones.push({ activo: true });
  if (query.q && opciones.buscarEn?.length) {
    const patron = `%${escaparLike(query.q)}%`;
    condiciones.push({ $or: opciones.buscarEn.map((columna) => ({ [columna]: { $like: patron } })) });
  }

  const traducir = opciones.ordenes?.[query.orden];
  const orden: Record<string, unknown>[] = [traducir ? traducir(query.direccion) : { [query.orden]: query.direccion }];
  // Desempate por id en la misma dirección: en un orden descendente, lo más reciente primero también entre empates
  if (query.orden !== 'id') orden.push({ id: query.direccion });

  const [datos, total] = await em.findAndCount(entidad, { $and: condiciones } as FilterQuery<T>, {
    populate: opciones.populate,
    orderBy: orden as QueryOrderMap<T>[],
    limit: query.tamanio,
    offset: (query.pagina - 1) * query.tamanio,
  } as FindOptions<T, P>);

  return { datos: datos as T[], total, pagina: query.pagina, tamanio: query.tamanio };
}
