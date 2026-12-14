import { em } from '../../shared/db/orm';
import type { Venta } from '../ventas/venta.entity';
import { NotaCredito, tieneReintegroPendiente } from './nota-credito.entity';

/** Notas de crédito parciales de una venta, con sus líneas. No incluye la nota por su cancelación. */
export function notasDeVenta(ventaId: number): Promise<NotaCredito[]> {
  return em().find(
    NotaCredito,
    { comprobante: { venta: ventaId } },
    { populate: ['lineas'], orderBy: { id: 'asc' }, refresh: true },
  );
}

/** Unidades devueltas de cada línea, por su id. */
export function devueltasPorLinea(notas: readonly NotaCredito[]): Map<number, number> {
  const devueltas = new Map<number, number>();
  for (const { lineaVenta, cantidad } of notas.flatMap((nota) => nota.lineas.getItems())) {
    devueltas.set(lineaVenta.id, (devueltas.get(lineaVenta.id) ?? 0) + cantidad);
  }
  return devueltas;
}

/** Lo que ya se devolvió al cliente por las notas de una venta, en centavos, y si alguna tiene su reintegro pendiente. */
export async function reintegrosDeVenta(venta: Venta): Promise<{ reintegrado: number; pendiente: boolean }> {
  const notas = await notasDeVenta(venta.id);
  return {
    reintegrado: notas.reduce((total, nota) => total + (nota.fechaReintegro ? nota.importeReintegro : 0), 0),
    pendiente: notas.some(tieneReintegroPendiente),
  };
}
