import type { ManejadorVenta } from '../../shared/db/eventos-venta';
import { pedidosService } from './pedidos.service';

/**
 * Lo que pedidos hace ante los eventos de una venta (convenciones, sección 7.8), dentro de su transacción:
 * - Completada: crea el pedido de la venta con envío (RNS-ENV-01).
 * - Editada: actualiza el pedido con la venta, o impide la edición si ya se despachó.
 * - Cancelada: cancela su pedido, o impide la cancelación si ya se despachó (RNS-VENTA-16).
 */
export const pedidosManejadoresVenta: ManejadorVenta[] = [
  {
    evento: 'COMPLETADA',
    modulo: 'pedidos',
    manejar: async (ventaId) => {
      await pedidosService.crearDeVenta(ventaId);
    },
  },
  {
    evento: 'EDITADA',
    modulo: 'pedidos',
    manejar: (ventaId) => pedidosService.actualizarDeVenta(ventaId),
  },
  {
    evento: 'CANCELADA',
    modulo: 'pedidos',
    manejar: (ventaId) => pedidosService.cancelarDeVenta(ventaId),
  },
];
