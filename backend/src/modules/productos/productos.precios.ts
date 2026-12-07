import { em } from '../../shared/db/orm';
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
