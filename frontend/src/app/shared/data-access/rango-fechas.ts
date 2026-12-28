import { PageQuery } from './page-query';

/** Diferencia horaria de Argentina, sin horario de verano: el día del filtro se interpreta en esa zona. */
const ZONA_ARGENTINA = '-03:00';

/** Día siguiente a una fecha `AAAA-MM-DD`, en el mismo formato. */
export function diaSiguiente(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + 1)).toISOString().slice(0, 10);
}

/** Los filtros `desde` y `hasta` de un listado, como días `AAAA-MM-DD`, tienen la fecha final antes de la inicial. */
export function rangoInvalido(consulta: PageQuery): boolean {
  const desde = consulta.filtros?.['desde'];
  const hasta = consulta.filtros?.['hasta'];
  return !!desde && !!hasta && desde > hasta;
}

/**
 * Consulta para la API a partir de la consulta de la URL: los días `desde` y `hasta` pasan a instantes con la zona de
 * Argentina. `hasta` es exclusivo en la API, de modo que el límite es el inicio del día siguiente y el último día del
 * rango queda incluido.
 */
export function conInstantes(consulta: PageQuery): PageQuery {
  const filtros = { ...consulta.filtros };
  if (filtros['desde']) filtros['desde'] = `${filtros['desde']}T00:00:00${ZONA_ARGENTINA}`;
  if (filtros['hasta']) {
    filtros['hasta'] = `${diaSiguiente(filtros['hasta'])}T00:00:00${ZONA_ARGENTINA}`;
  }
  return { ...consulta, filtros };
}
