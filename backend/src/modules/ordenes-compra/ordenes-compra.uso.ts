import { em } from '../../shared/db/orm';
import type { VerificadorUso } from '../../shared/db/uso';
import { LineaOrdenCompra } from './linea-orden-compra.entity';
import { OrdenCompra } from './orden-compra.entity';

/**
 * Usos que declara el módulo de órdenes de compra (convenciones, sección 7.2): un proveedor con órdenes, en cualquier
 * estado, y una variante o un producto incluidos en alguna orden están utilizados, y su baja es lógica (decisiones de
 * implementación, PROVEEDOR y PRODUCTO, «Baja»).
 */
export const ordenesCompraVerificadoresUso: VerificadorUso[] = [
  {
    recurso: 'proveedor',
    modulo: 'ordenes-compra',
    enUso: async (id) => (await em().count(OrdenCompra, { proveedor: id })) > 0,
  },
  {
    recurso: 'variante',
    modulo: 'ordenes-compra',
    enUso: async (id) => (await em().count(LineaOrdenCompra, { variante: id })) > 0,
  },
  {
    recurso: 'producto',
    modulo: 'ordenes-compra',
    enUso: async (id) => (await em().count(LineaOrdenCompra, { variante: { producto: id } })) > 0,
  },
];
