import type { ManejadorVenta } from '../../shared/db/eventos-venta';
import { devolucionesService } from './devoluciones.service';

/**
 * Lo que devoluciones hace ante los eventos de una venta (convenciones, sección 7.8): impide cancelar una venta con
 * devoluciones en curso, para que su importe no se reintegre dos veces, y editarla, para que no cambien las unidades
 * que la devolución tomó.
 */
export const devolucionesManejadoresVenta: ManejadorVenta[] = [
  {
    evento: 'CANCELADA',
    modulo: 'devoluciones',
    manejar: (ventaId) => devolucionesService.impedirCancelacionConDevoluciones(ventaId),
  },
  {
    evento: 'EDITADA',
    modulo: 'devoluciones',
    manejar: (ventaId) => devolucionesService.impedirEdicionConDevoluciones(ventaId),
  },
];
