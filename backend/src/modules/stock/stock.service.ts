import { em } from '../../shared/db/orm';
import type { ProductoVariante } from '../productos/producto-variante.entity';
import { StockDisponible } from './stock-disponible.entity';

/**
 * Operaciones sobre el stock que necesitan otros módulos (productos). La consulta, los movimientos y los ajustes
 * manuales (CUU9.5) se incorporan con la feature de stock.
 */
/** Nivel de stock de un producto, según la suma del stock disponible de sus variantes. */
export type NivelStock = 'BAJO' | 'SIN_STOCK';

export const stockService = {
  /**
   * RNS-MOV-09: crea el stock de una variante nueva, en 0. El stock entra por compras o ajustes, nunca por el alta. Queda
   * registrado en el EntityManager en uso; lo guarda el flush de quien lo llama.
   */
  crearParaVariante(variante: ProductoVariante): StockDisponible {
    return em().create(StockDisponible, { variante });
  },

  /**
   * Ids de los productos con stock bajo (la suma de sus variantes es menor que su stock mínimo) o sin stock (la suma es
   * 0). Lo usa el listado de productos para filtrar.
   */
  async productosPorNivel(nivel: NivelStock): Promise<number[]> {
    const condicion = nivel === 'BAJO' ? '< p.stock_minimo' : '= 0';
    const filas: { id: number }[] = await em().getConnection().execute(
      `select p.id from producto p
         left join producto_variante v on v.producto_id = p.id
         left join stock_disponible s on s.variante_id = v.id
       group by p.id, p.stock_minimo
       having coalesce(sum(s.cantidad_disponible), 0) ${condicion}`,
    );
    return filas.map((fila) => Number(fila.id));
  },

  /** Elimina el stock de las variantes que se eliminan. Lo confirma el flush de quien lo llama. */
  async eliminarDeVariantes(variantes: ProductoVariante[]): Promise<void> {
    if (variantes.length === 0) return;
    const stocks = await em().find(StockDisponible, { variante: { $in: variantes } });
    for (const stock of stocks) em().remove(stock);
  },
};
