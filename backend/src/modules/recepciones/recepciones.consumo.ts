import { em } from '../../shared/db/orm';
import { LineaRecepcion } from './linea-recepcion.entity';
import { agruparItems, type LineaDeItem } from './recepciones.items';
import { repartoDeReposiciones, type RemitoDeLinea } from './recepciones.reposicion';

/**
 * Lo que las recepciones declararon y consumieron de las órdenes de compra. Lo leen el módulo de órdenes de compra, para
 * sus cantidades derivadas (`ordenes-compra.cantidades.ts`), y el de comprobantes de proveedor, para la imputación, sin
 * conocer cómo se agrupan las líneas de un remito.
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

/** Lo que los remitos tomaron de una línea de orden. */
export interface ConsumoDeRemitos {
  /** De los remitos registrados contra órdenes: la mayor de su cantidad del remito y su cantidad recibida. */
  contraOrdenes: number;
  /** De los registrados contra facturas, que ya consumieron la orden: solo cuenta lo que excede a lo facturado. */
  contraFacturas: number;
  /** Unidades no recibidas que liberó la resolución ESPERAR_REPOSICION. */
  liberado: number;
}

/** Ítems de cada recepción para esas líneas de orden, en orden de registro. Una sola consulta. */
async function itemsDeLineas(lineaOrdenIds: readonly number[]) {
  const lineas = await em().find(
    LineaRecepcion,
    { lineaOrden: { $in: [...lineaOrdenIds] } },
    { populate: ['recepcion.ordenes'], orderBy: { recepcion: { id: 'asc' }, id: 'asc' }, refresh: true },
  );
  const porRecepcion = new Map<number, LineaRecepcion[]>();
  for (const linea of lineas) {
    porRecepcion.set(linea.recepcion.id, [...(porRecepcion.get(linea.recepcion.id) ?? []), linea]);
  }
  return [...porRecepcion].flatMap(([recepcionId, propias]) =>
    agruparItems(propias.map(lineaDeItem)).map((item) => ({
      recepcionId,
      lineaOrdenId: item.lineaOrdenId!,
      solicitada: propias.find((linea) => linea.lineaOrden!.id === item.lineaOrdenId)!.cantidadSolicitada,
      contraOrdenes: propias[0]!.recepcion.ordenes.length > 0,
      item,
    })),
  );
}

/**
 * Lo que consumieron los remitos de cada línea de orden (decisiones de implementación, ORDEN_COMPRA). Las líneas sin
 * recepciones no figuran.
 */
export async function consumosDeRemitos(lineaOrdenIds: readonly number[]): Promise<Map<number, ConsumoDeRemitos>> {
  const consumos = new Map<number, ConsumoDeRemitos>();
  if (lineaOrdenIds.length === 0) return consumos;
  for (const { lineaOrdenId, contraOrdenes, item } of await itemsDeLineas(lineaOrdenIds)) {
    const propio = consumos.get(lineaOrdenId) ?? { contraOrdenes: 0, contraFacturas: 0, liberado: 0 };
    propio[contraOrdenes ? 'contraOrdenes' : 'contraFacturas'] += item.consumo;
    propio.liberado += item.liberado;
    consumos.set(lineaOrdenId, propio);
  }
  return consumos;
}

/**
 * Lo que declaró cada remito de esas líneas de orden y lo que puede estar reponiendo de los anteriores (decisiones de
 * implementación, COMPROBANTE_PROVEEDOR, «Reposición»), en orden de registro.
 */
export async function remitosDeLineas(lineaOrdenIds: readonly number[]): Promise<Map<number, RemitoDeLinea[]>> {
  const remitos = new Map<number, RemitoDeLinea[]>();
  if (lineaOrdenIds.length === 0) return remitos;
  const porLinea = new Map<number, { recepcionId: number; declarado: number; liberado: number; solicitada: number }[]>();
  for (const { recepcionId, lineaOrdenId, solicitada, item } of await itemsDeLineas(lineaOrdenIds)) {
    porLinea.set(lineaOrdenId, [
      ...(porLinea.get(lineaOrdenId) ?? []),
      { recepcionId, declarado: item.remito, liberado: item.liberado, solicitada },
    ]);
  }
  for (const [lineaOrdenId, propios] of porLinea) {
    remitos.set(lineaOrdenId, repartoDeReposiciones(propios, propios[0]!.solicitada));
  }
  return remitos;
}

/** Si la orden tiene recepciones registradas: cada orden asociada tiene al menos una línea en la recepción. */
export async function ordenTieneRecepciones(ordenId: number): Promise<boolean> {
  return (await em().count(LineaRecepcion, { lineaOrden: { orden: ordenId } })) > 0;
}
