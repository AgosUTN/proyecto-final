import { em } from '../../shared/db/orm';
import type { VerificadorUso } from '../../shared/db/uso';
import { Descuento } from './descuento.entity';

/**
 * Usos que declara el módulo de descuentos (convenciones, sección 7.2): una categoría, un producto o una variante que
 * son el alcance de algún descuento están utilizados, y su baja es lógica. El descuento conserva así su historial.
 */
export const descuentosVerificadoresUso: VerificadorUso[] = [
  {
    recurso: 'categoria',
    modulo: 'descuentos',
    enUso: async (id) => (await em().count(Descuento, { categoria: id })) > 0,
  },
  {
    recurso: 'producto',
    modulo: 'descuentos',
    enUso: async (id) => (await em().count(Descuento, { producto: id })) > 0,
  },
  {
    recurso: 'variante',
    modulo: 'descuentos',
    enUso: async (id) => (await em().count(Descuento, { variante: id })) > 0,
  },
];
