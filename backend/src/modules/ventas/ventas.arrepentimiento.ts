import { diaEnArgentina, sumarDias } from '../../shared/fecha';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { DIAS_MINIMOS_A_DISTANCIA } from '../politica-devolucion/politica-devolucion.schemas';
import type { Venta } from './venta.entity';
import { seEntregaAlCompletarse } from './ventas.entrega';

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
  /** Último día del plazo; `null` mientras el pedido de la venta no se entregó, porque corre desde su entrega. */
  hasta: string | null;
  vigente: boolean;
}

/** Días del arrepentimiento de una venta a distancia: los que la política tenía al registrarla, con el mínimo legal. */
export function diasDeArrepentimiento(venta: Venta): number {
  return Math.max(venta.diasArrepentimiento ?? DIAS_MINIMOS_A_DISTANCIA, DIAS_MINIMOS_A_DISTANCIA);
}

/**
 * Días en que la venta admite una devolución sin un motivo imputable al negocio (decisiones de implementación,
 * POLITICA_DEVOLUCION): en una venta a distancia, su plazo de arrepentimiento; en las demás, la mayorista incluida, el de
 * la política del local. Se cuentan desde la entrega (`diaDeEntrega`). Lo usan el detalle de la venta y la solicitud.
 */
export function diasSinMotivo(venta: Venta, diasDeLaPolitica: number): number {
  return esADistancia(venta.canal.nombre) ? diasDeArrepentimiento(venta) : diasDeLaPolitica;
}

/**
 * Día desde el que corren los plazos de devolución: el de la entrega que registró el pedido o el del retiro de la compra
 * de la tienda online (`entregaRegistrada`) o, en las demás ventas, el de la venta. `null` si la venta lleva un pedido que
 * todavía no se entregó o es una compra de la tienda que todavía no se retiró.
 */
export function diaDeEntrega(venta: Venta, entregaDelPedido: Date | null): string | null {
  if (entregaDelPedido) return diaEnArgentina(entregaDelPedido);
  return seEntregaAlCompletarse(venta) ? diaEnArgentina(venta.fechaCompletada ?? venta.fechaVenta) : null;
}

/**
 * Plazo de arrepentimiento de una venta a distancia (decisiones de implementación, VENTA); `null` en las demás. Corre
 * desde la entrega del pedido o, sin pedido, desde la venta. Mientras el pedido no se entregó, se considera vigente.
 */
export function arrepentimientoDe(venta: Venta, entregaDelPedido: Date | null = null): Arrepentimiento | null {
  if (!esADistancia(venta.canal.nombre)) return null;
  const dias = diasDeArrepentimiento(venta);
  const desde = diaDeEntrega(venta, entregaDelPedido);
  if (!desde) return { dias, hasta: null, vigente: true };
  const hasta = sumarDias(desde, dias);
  return { dias, hasta, vigente: diaEnArgentina() <= hasta };
}
