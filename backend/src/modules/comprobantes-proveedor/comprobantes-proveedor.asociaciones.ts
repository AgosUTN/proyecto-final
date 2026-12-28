import { EstadoOrdenCompra } from '../ordenes-compra/orden-compra.entity';
import type { RecepcionMercaderia } from '../recepciones/recepcion-mercaderia.entity';
import { lineaDeItem } from '../recepciones/recepciones.consumo';
import { agruparItems, claveDeItem, type Item, type LineaDeItem } from '../recepciones/recepciones.items';
import { EstadoComprobanteProveedor, type ComprobanteProveedor } from './comprobante-proveedor.entity';
import { gruposDeProveedor, llegoPrimero } from './comprobantes-proveedor.grupos';
import { claveDeRemito } from './comprobantes-proveedor.reparto';
import type { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

/**
 * Documentos que puede invocar el que llega segundo (decisiones de implementación, RECEPCIÓN_MERCADERÍA y
 * COMPROBANTE_PROVEEDOR): las facturas que esperan un remito y los remitos con ítems sin factura. Los usan las precargas
 * y el registro, con el mismo cálculo de la imputación.
 */

/** Factura que espera remitos, con las líneas que ninguno cubrió por completo. */
export interface FacturaPorCubrir {
  factura: ComprobanteProveedor;
  lineas: { linea: LineaComprobanteProveedor; sinCubrir: number }[];
}

/** Remito con ítems que ninguna factura cubrió por completo. */
export interface RemitoPorFacturar {
  recepcion: RecepcionMercaderia;
  items: { item: Item<LineaDeItem>; clave: string; sinFactura: number }[];
}

/** Si la factura puede recibir un remito: llegó antes que él, está PENDIENTE y su orden no se cerró con faltante. */
function esperaRemito(factura: ComprobanteProveedor): boolean {
  return (
    llegoPrimero(factura) &&
    factura.estado === EstadoComprobanteProveedor.PENDIENTE &&
    factura.orden!.estado !== EstadoOrdenCompra.COMPLETADA_CON_FALTANTE
  );
}

/** Facturas del proveedor que un remito puede invocar, en orden de registro. */
export async function facturasPorCubrir(proveedorId: number): Promise<FacturaPorCubrir[]> {
  return (await gruposDeProveedor(proveedorId))
    .flatMap(({ facturas, reparto }) =>
      facturas.filter(esperaRemito).map((factura) => ({
        factura,
        lineas: factura.lineas.getItems().flatMap((linea) => {
          const sinCubrir = reparto.lineas.get(linea.id)?.sinRemito ?? 0;
          return sinCubrir > 0 ? [{ linea, sinCubrir }] : [];
        }),
      })),
    )
    .filter(({ lineas }) => lineas.length > 0)
    .sort((a, b) => a.factura.id - b.factura.id);
}

/** Remitos del proveedor que una factura puede invocar, en orden de registro. */
export async function remitosPorFacturar(proveedorId: number): Promise<RemitoPorFacturar[]> {
  return (await gruposDeProveedor(proveedorId))
    .flatMap(({ recepciones, reparto }) =>
      recepciones.map((recepcion) => ({
        recepcion,
        items: agruparItems(recepcion.lineas.getItems().map(lineaDeItem)).flatMap((item) => {
          const clave = claveDeItem(item);
          const sinFactura = reparto.sinFactura.get(claveDeRemito(recepcion.id, clave)) ?? 0;
          return sinFactura > 0 ? [{ item, clave, sinFactura }] : [];
        }),
      })),
    )
    .filter(({ items }) => items.length > 0)
    .sort((a, b) => a.recepcion.id - b.recepcion.id);
}
