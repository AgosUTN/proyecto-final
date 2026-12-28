import { em } from '../../shared/db/orm';
import { LineaRecepcion, ResolucionIncidencia } from '../recepciones/linea-recepcion.entity';
import { lineaDeItem } from '../recepciones/recepciones.consumo';
import { agruparItems, claveDeItem, unidadesDeIncidencia } from '../recepciones/recepciones.items';
import { EstadoComprobanteProveedor, type ComprobanteProveedor } from './comprobante-proveedor.entity';
import { claveDeLineaFactura } from './comprobantes-proveedor.grupos';
import { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

/** Incidencia de un remito que espera la nota de crédito del proveedor. */
export interface IncidenciaPorAcreditar {
  /** Con su recepción y su variante cargadas. */
  linea: LineaRecepcion;
  /** Línea de la factura con el mismo ítem. */
  lineaFactura: LineaComprobanteProveedor;
  /** Unidades no conformes más el faltante que alcanza. */
  unidades: number;
}

/**
 * Incidencias resueltas con NOTA_CREDITO_PROVEEDOR en los remitos asociados con la factura, de alguna de sus líneas y
 * sin una nota vigente que las cubra (decisiones de implementación, COMPROBANTE_PROVEEDOR, «Notas de crédito»). Requiere
 * las líneas y los remitos de la factura cargados.
 */
export async function incidenciasPorAcreditar(factura: ComprobanteProveedor): Promise<IncidenciaPorAcreditar[]> {
  const recepcionIds = factura.recepciones.getItems().map((recepcion) => recepcion.id);
  if (recepcionIds.length === 0) return [];
  const lineas = await em().find(
    LineaRecepcion,
    { recepcion: { $in: recepcionIds } },
    { populate: ['recepcion', 'variante.producto'], orderBy: { id: 'asc' }, refresh: true },
  );
  const cubiertas = await em().find(LineaComprobanteProveedor, {
    lineaRecepcion: { $in: lineas.map((linea) => linea.id) },
    comprobante: { estado: { $ne: EstadoComprobanteProveedor.ANULADO } },
  });
  const conNota = new Set(cubiertas.map((linea) => linea.lineaRecepcion!.id));
  const porItem = new Map(factura.lineas.getItems().map((linea) => [claveDeLineaFactura(linea), linea]));

  return recepcionIds.flatMap((recepcionId) => {
    const propias = lineas.filter((linea) => linea.recepcion.id === recepcionId);
    const formas = new Map(propias.map((linea) => [lineaDeItem(linea), linea]));
    return agruparItems([...formas.keys()]).flatMap((item) => {
      const lineaFactura = porItem.get(claveDeItem(item));
      if (!lineaFactura) return [];
      return item.lineas.flatMap((propia): IncidenciaPorAcreditar[] => {
        const linea = formas.get(propia)!;
        const espera = propia.resolucion === ResolucionIncidencia.NOTA_CREDITO_PROVEEDOR && !conNota.has(linea.id);
        return espera ? [{ linea, lineaFactura, unidades: unidadesDeIncidencia(propia, item) }] : [];
      });
    });
  });
}
