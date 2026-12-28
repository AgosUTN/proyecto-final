import { em } from '../../shared/db/orm';
import { ProductoCosto } from './producto-costo.entity';
import { ProductoPrecio } from './producto-precio.entity';

/**
 * Precio de venta vigente de cada producto, en centavos (RNS-STK-18): el más reciente que no sea posterior al momento
 * de la consulta. Los productos sin un precio que ya rija no figuran en el resultado. Lo usan el stock y las ventas.
 */
export async function preciosVigentes(productoIds: number[], ahora = new Date()): Promise<Map<number, number>> {
  const vigentes = new Map<number, number>();
  if (productoIds.length === 0) return vigentes;
  const precios = await em().find(
    ProductoPrecio,
    { producto: { $in: productoIds }, precioDesde: { $lte: ahora } },
    { orderBy: [{ precioDesde: 'desc' }, { id: 'desc' }] },
  );
  // Están del más reciente al más antiguo: el primero de cada producto es el vigente
  for (const precio of precios) {
    if (!vigentes.has(precio.producto.id)) vigentes.set(precio.producto.id, precio.valor);
  }
  return vigentes;
}

/**
 * Costo de compra vigente de cada producto, en centavos (RNS-STK-18): el más reciente que no sea posterior al momento
 * de la consulta. Los productos sin un costo que ya rija no figuran en el resultado. Lo usan las órdenes de compra para
 * precargar el precio de sus líneas.
 */
export async function costosVigentes(productoIds: number[], ahora = new Date()): Promise<Map<number, number>> {
  const vigentes = new Map<number, number>();
  if (productoIds.length === 0) return vigentes;
  const costos = await em().find(
    ProductoCosto,
    { producto: { $in: productoIds }, fechaDesde: { $lte: ahora } },
    { orderBy: [{ fechaDesde: 'desc' }, { id: 'desc' }] },
  );
  // Están del más reciente al más antiguo: el primero de cada producto es el vigente
  for (const costo of costos) {
    if (!vigentes.has(costo.producto.id)) vigentes.set(costo.producto.id, costo.valor);
  }
  return vigentes;
}
