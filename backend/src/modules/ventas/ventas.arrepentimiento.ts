import { diaEnArgentina, sumarDias } from '../../shared/fecha';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { DIAS_MINIMOS_A_DISTANCIA } from '../politica-devolucion/politica-devolucion.schemas';
import type { Venta } from './venta.entity';
import { llevaPedido } from './ventas.entrega';

/**
 * Canales de las ventas a distancia: el comprador puede arrepentirse dentro del plazo de la Ley 24.240 (artículo 34).
 * La venta mayorista no es una relación de consumo.
 */
const CANALES_A_DISTANCIA: readonly NombreCanalVenta[] = [
  NombreCanalVenta.REDES_SOCIALES,
  NombreCanalVenta.ECOMMERCE_PROPIO,
  NombreCanalVenta.MERCADO_LIBRE,
];

export function esADistancia(canal: NombreCanalVenta): boolean {
  return CANALES_A_DISTANCIA.includes(canal);
}

export interface Arrepentimiento {
  /** Días corridos desde la entrega. */
  dias: number;
  /** Último día del plazo; `null` si la venta lleva pedido, porque corre desde su entrega. */
  hasta: string | null;
  vigente: boolean;
}

/**
 * Plazo de arrepentimiento de una venta a distancia (decisiones de implementación, VENTA); `null` en las demás. Rige el
 * que la política tenía al registrarla. La fecha de entrega de una venta con pedido la registra ese módulo: mientras no
 * se conozca, el plazo se considera vigente.
 */
export function arrepentimientoDe(venta: Venta): Arrepentimiento | null {
  if (!esADistancia(venta.canal.nombre)) return null;
  const dias = venta.diasArrepentimiento ?? DIAS_MINIMOS_A_DISTANCIA;
  if (llevaPedido(venta)) return { dias, hasta: null, vigente: true };
  const hasta = sumarDias(diaEnArgentina(venta.fechaCompletada ?? venta.fechaVenta), dias);
  return { dias, hasta, vigente: diaEnArgentina() <= hasta };
}
