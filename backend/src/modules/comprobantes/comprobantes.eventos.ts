import type { ManejadorVenta } from '../../shared/db/eventos-venta';
import { em } from '../../shared/db/orm';
import { Comprobante } from './comprobante.entity';
import { comprobantesService } from './comprobantes.service';

/**
 * Lo que comprobantes hace ante los eventos de una venta (convenciones, sección 7.8), dentro de su transacción:
 * - Completada: emite su ticket (RNS-VENTA-04).
 * - Editada: corrige los importes y el receptor de su ticket (decisiones de implementación, COMPROBANTE).
 * - Cancelada: emite la nota de crédito por el saldo de su factura o de su ticket (RNS-VENTA-16). Una venta cancelada
 *   antes de completarse no tiene comprobantes y no lleva nota.
 */
export const comprobantesManejadoresVenta: ManejadorVenta[] = [
  {
    evento: 'COMPLETADA',
    modulo: 'comprobantes',
    manejar: async (ventaId) => {
      await comprobantesService.emitirTicket(ventaId);
    },
  },
  {
    evento: 'EDITADA',
    modulo: 'comprobantes',
    manejar: (ventaId) => comprobantesService.corregirTicket(ventaId),
  },
  {
    evento: 'CANCELADA',
    modulo: 'comprobantes',
    manejar: async (ventaId) => {
      if ((await em().count(Comprobante, { venta: ventaId })) === 0) return;
      await comprobantesService.emitirNotaDeCredito(ventaId);
    },
  },
];
