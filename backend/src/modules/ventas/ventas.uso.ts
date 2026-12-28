import { em } from '../../shared/db/orm';
import type { VerificadorUso } from '../../shared/db/uso';
import { LineaVenta } from './linea-venta.entity';
import { Venta } from './venta.entity';

/**
 * Usos que declara el módulo de ventas (convenciones, sección 7.2): una variante o un producto con líneas de venta y un
 * cliente mayorista con ventas están utilizados, así que se desactivan en lugar de eliminarse.
 */
export const ventasVerificadoresUso: VerificadorUso[] = [
  {
    recurso: 'variante',
    modulo: 'ventas',
    enUso: async (id) => (await em().count(LineaVenta, { variante: id })) > 0,
  },
  {
    recurso: 'producto',
    modulo: 'ventas',
    enUso: async (id) => (await em().count(LineaVenta, { variante: { producto: id } })) > 0,
  },
  {
    recurso: 'cliente-mayorista',
    modulo: 'ventas',
    enUso: async (id) => (await em().count(Venta, { clienteMayorista: id })) > 0,
  },
];
