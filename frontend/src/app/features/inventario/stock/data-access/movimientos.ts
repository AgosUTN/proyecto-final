import { NOMBRE_TIPO_MOVIMIENTO } from '@core/estados/nombres';
import { NivelStock, StockFilaDto, TipoMovimientoStock } from './models/stock.dto';

export { cantidadConSigno } from '@core/formatters/cantidad';

/** Nombre de cada tipo de movimiento (RNS-MOV-06). Vive en `core`, porque también lo usa el detalle de venta. */
export const TEXTOS_TIPO_MOVIMIENTO: Record<TipoMovimientoStock, string> = NOMBRE_TIPO_MOVIMIENTO;

export interface SelloNivel {
  texto: string;
  tono: 'exito' | 'adv' | 'error';
}

/** Sello de cada nivel de stock; sin nivel, la variante tiene stock suficiente. */
export function selloDeNivel(nivel: NivelStock | null): SelloNivel {
  if (nivel === 'SIN_STOCK') return { texto: 'Sin stock', tono: 'error' };
  if (nivel === 'BAJO') return { texto: 'Stock bajo', tono: 'adv' };
  return { texto: 'Con stock', tono: 'exito' };
}

/** Color, material y tamaño presentes en la variante: `Ámbar · Vidrio · 350 ml`. */
export function atributosDe(fila: Pick<StockFilaDto, 'color' | 'material' | 'tamanio'>): string {
  return [fila.color, fila.material, fila.tamanio].filter((v): v is string => !!v).join(' · ');
}

export type ModoAjuste = 'DIFERENCIA' | 'CONTEO';
export type TipoAjuste = Extract<TipoMovimientoStock, 'AJUSTE_INVENTARIO' | 'PERDIDA'>;

/**
 * Diferencia que registra un ajuste, con el signo del movimiento: por diferencia, la cantidad tal cual; en la pérdida,
 * las unidades perdidas en negativo; por conteo, lo contado menos lo registrado. El backend la recalcula con el stock
 * bloqueado; acá se usa para mostrar el resultado antes de confirmar.
 */
export function diferenciaDeAjuste(
  tipo: TipoAjuste,
  modo: ModoAjuste,
  cantidad: number,
  disponible: number,
): number {
  if (tipo === 'PERDIDA') return -cantidad;
  return modo === 'CONTEO' ? cantidad - disponible : cantidad;
}

/** Diferencia horaria de Argentina, sin horario de verano: el día de un filtro se interpreta en esa zona. */
const ZONA_ARGENTINA = '-03:00';

/** Instante de inicio de un día `AAAA-MM-DD` en Argentina; con `siguiente`, el del día posterior (límite exclusivo). */
export function inicioDelDia(dia: string, siguiente = false): string {
  if (!siguiente) return `${dia}T00:00:00${ZONA_ARGENTINA}`;
  const fecha = new Date(`${dia}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + 1);
  return `${fecha.toISOString().slice(0, 10)}T00:00:00${ZONA_ARGENTINA}`;
}
