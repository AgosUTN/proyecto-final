import { em } from '../../shared/db/orm';
import { EstadoComprobanteProveedor, TipoComprobanteProveedor } from './comprobante-proveedor.entity';
import { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

/**
 * Lo que los comprobantes del proveedor facturaron y consumieron de las órdenes de compra. Lo lee el módulo de órdenes de
 * compra para sus cantidades derivadas (`ordenes-compra.cantidades.ts`).
 */

export interface ConsumoDeFacturas {
  /** De las facturas que consumieron la línea: las que llegaron antes que el remito y las de servicios. */
  consumida: number;
  /** Facturas menos notas de crédito. */
  facturada: number;
}

/** Cantidades facturadas y consumidas de cada línea de orden, sin los comprobantes anulados. Una sola consulta. */
export async function consumosDeFacturas(lineaOrdenIds: readonly number[]): Promise<Map<number, ConsumoDeFacturas>> {
  const consumos = new Map<number, ConsumoDeFacturas>();
  if (lineaOrdenIds.length === 0) return consumos;
  const lineas = await em().find(
    LineaComprobanteProveedor,
    {
      lineaOrden: { $in: [...lineaOrdenIds] },
      comprobante: { estado: { $ne: EstadoComprobanteProveedor.ANULADO } },
    },
    { populate: ['comprobante'], refresh: true },
  );
  for (const linea of lineas) {
    const id = linea.lineaOrden!.id;
    const propio = consumos.get(id) ?? { consumida: 0, facturada: 0 };
    if (linea.comprobante.tipo === TipoComprobanteProveedor.FACTURA) {
      propio.facturada += linea.cantidad;
      if (linea.comprobante.orden) propio.consumida += linea.cantidad;
    } else {
      propio.facturada -= linea.cantidad;
    }
    consumos.set(id, propio);
  }
  return consumos;
}

/** Si la orden tiene facturas no anuladas, que impiden cancelarla. */
export async function ordenTieneFacturas(ordenId: number): Promise<boolean> {
  return (
    (await em().count(LineaComprobanteProveedor, {
      lineaOrden: { orden: ordenId },
      comprobante: {
        tipo: TipoComprobanteProveedor.FACTURA,
        estado: { $ne: EstadoComprobanteProveedor.ANULADO },
      },
    })) > 0
  );
}
