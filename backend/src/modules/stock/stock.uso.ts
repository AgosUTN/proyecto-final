import { em } from '../../shared/db/orm';
import type { VerificadorUso } from '../../shared/db/uso';
import { MovimientoStock } from './movimiento-stock.entity';

/**
 * Usos que declara el módulo de stock (convenciones, sección 7.2): una variante con movimientos está utilizada, así que
 * su producto se desactiva en lugar de eliminarse y la variante no se quita en la edición.
 */
export const stockVerificadoresUso: VerificadorUso[] = [
  {
    recurso: 'variante',
    modulo: 'stock',
    enUso: async (id) => (await em().count(MovimientoStock, { variante: id })) > 0,
  },
];
