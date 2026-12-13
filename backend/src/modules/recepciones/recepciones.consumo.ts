import { em } from '../../shared/db/orm';
import { LineaRecepcion } from './linea-recepcion.entity';
import { agruparItems, type LineaDeItem } from './recepciones.items';

/**
 * Lo que las recepciones consumieron de las órdenes de compra. Lo lee el módulo de órdenes de compra para calcular sus
 * cantidades derivadas (`ordenes-compra.cantidades.ts`), sin conocer cómo se agrupan las líneas de un remito.
 */

/** Datos de una línea guardada para agruparla en su ítem. Requiere la línea de orden y la variante como referencias. */
export function lineaDeItem(linea: LineaRecepcion): LineaDeItem {
  return {
    lineaOrdenId: linea.lineaOrden?.id ?? null,
    varianteId: linea.variante.id,
    estado: linea.estadoProducto,
    cantidadRemito: linea.cantidadRemito,
    cantidadRecibida: linea.cantidadRecibida,
    resolucion: linea.resolucion ?? null,
  };
}

/**
 * Cantidad consumida por los remitos de cada línea de orden (decisiones de implementación, ORDEN_COMPRA): por cada
 * recepción, el consumo de su ítem menos lo liberado por ESPERAR_REPOSICION. Una sola consulta; las líneas sin
 * recepciones no figuran.
 */
export async function consumosDeRemitos(lineaOrdenIds: readonly number[]): Promise<Map<number, number>> {
  const consumos = new Map<number, number>();
  if (lineaOrdenIds.length === 0) return consumos;
  const lineas = await em().find(
    LineaRecepcion,
    { lineaOrden: { $in: [...lineaOrdenIds] } },
    { orderBy: { id: 'asc' }, refresh: true },
  );
  const porRecepcion = new Map<number, LineaDeItem[]>();
  for (const linea of lineas) {
    porRecepcion.set(linea.recepcion.id, [...(porRecepcion.get(linea.recepcion.id) ?? []), lineaDeItem(linea)]);
  }
  for (const lineasDeRecepcion of porRecepcion.values()) {
    for (const item of agruparItems(lineasDeRecepcion)) {
      const id = item.lineaOrdenId!;
      consumos.set(id, (consumos.get(id) ?? 0) + item.consumo - item.liberado);
    }
  }
  return consumos;
}

/** Si la orden tiene recepciones registradas: cada orden asociada tiene al menos una línea en la recepción. */
export async function ordenTieneRecepciones(ordenId: number): Promise<boolean> {
  return (await em().count(LineaRecepcion, { lineaOrden: { orden: ordenId } })) > 0;
}
