import { Permiso, cumplePermiso } from '@core/auth/permisos';
import { FeatureDef, GRUPOS_NAV, GrupoNav, NavItem } from './feature.types';

export interface GrupoMenu {
  /** null: ítems frecuentes, al comienzo del menú. */
  grupo: GrupoNav | null;
  items: NavItem[];
}

/** Ítem que coincide con la búsqueda del menú, con el tramo de la etiqueta que coincide. */
export interface ResultadoMenu {
  item: NavItem;
  grupo: GrupoNav | null;
  /** Inicio y fin (exclusivo) del texto que coincide en la etiqueta; null si coincide el nombre del grupo. */
  tramo: readonly [number, number] | null;
}

const porEtiqueta = (a: NavItem, b: NavItem) => a.etiqueta.localeCompare(b.etiqueta, 'es');

/**
 * Reúne los ítems de menú de todas las features y deja solo los que el usuario puede ver según su permiso
 * (arquitectura-frontend.md, sección 5.5). Primero van los ítems frecuentes, sin grupo, por su `orden`; después, los
 * grupos en orden alfabético, cada uno con sus ítems también en orden alfabético, para que una opción nueva tenga un
 * lugar previsible. No existe una lista central de ítems.
 */
export function construirMenu(
  features: FeatureDef[],
  puede: (permiso: Permiso) => boolean = () => true,
): GrupoMenu[] {
  const items = features.flatMap((f) => f.nav ?? []).filter((i) => cumplePermiso(i.permiso, puede));

  const sueltos: GrupoMenu = {
    grupo: null,
    items: items.filter((i) => !i.grupo).sort((a, b) => a.orden - b.orden),
  };
  const agrupados = GRUPOS_NAV.map((grupo) => ({
    grupo,
    items: items.filter((i) => i.grupo === grupo).sort(porEtiqueta),
  }));

  return [sueltos, ...agrupados].filter((g) => g.items.length > 0);
}

/**
 * Texto en minúsculas y sin acentos, con un carácter por cada carácter del original, para que las posiciones de una
 * coincidencia valgan también en el texto original.
 */
export function normalizarBusqueda(texto: string): string {
  return Array.from(texto, (c) => {
    const base = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return base.length === 1 ? base : c.toLowerCase().charAt(0) || c;
  }).join('');
}

/**
 * Ítems del menú cuya etiqueta o grupo contiene el texto buscado, sin distinguir mayúsculas ni acentos, en orden
 * alfabético.
 */
export function buscarEnMenu(menu: GrupoMenu[], texto: string): ResultadoMenu[] {
  const buscado = normalizarBusqueda(texto.trim());
  if (!buscado) return [];
  return menu
    .flatMap(({ grupo, items }) =>
      items.flatMap((item): ResultadoMenu[] => {
        const inicio = normalizarBusqueda(item.etiqueta).indexOf(buscado);
        if (inicio >= 0) return [{ item, grupo, tramo: [inicio, inicio + buscado.length] }];
        return grupo && normalizarBusqueda(grupo).includes(buscado) ? [{ item, grupo, tramo: null }] : [];
      }),
    )
    .sort((a, b) => porEtiqueta(a.item, b.item));
}

/**
 * Ítem del menú de la página actual: el de la ruta más larga que es prefijo de la URL. Así el historial de ventas
 * (`/ventas`) queda marcado en el detalle de una venta, y el mostrador (`/ventas/mostrador`), en el suyo.
 */
export function opcionActiva(menu: GrupoMenu[], url: string): NavItem | null {
  const ruta = url.split(/[?#]/)[0];
  let activa: NavItem | null = null;
  for (const item of menu.flatMap((g) => g.items)) {
    const coincide = ruta === item.ruta || ruta.startsWith(`${item.ruta}/`);
    if (coincide && (!activa || item.ruta.length > activa.ruta.length)) activa = item;
  }
  return activa;
}
