import { em } from '../../shared/db/orm';
import { compromisosPagoService } from '../compromisos-pago/compromisos-pago.service';
import { RecepcionMercaderia } from '../recepciones/recepcion-mercaderia.entity';
import {
  ComprobanteProveedor,
  EstadoComprobanteProveedor,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';
import {
  coberturaDe,
  CoberturaLineaFactura,
  esDeServicio,
  gruposDe,
  type GrupoDeImputacion,
} from './comprobantes-proveedor.grupos';

/**
 * Imputación de las facturas contra los remitos de su grupo (decisiones de implementación, COMPROBANTE_PROVEEDOR). Es el
 * único lugar que cambia una factura entre PENDIENTE, OBSERVADO e IMPUTADO. Se ejecuta dentro de la transacción del
 * documento que la origina, con el proveedor bloqueado (`proveedoresService.bloquear`) y en READ COMMITTED.
 */

/** Cobertura de cada línea de una factura. Un servicio está cubierto: su cantidad se controló contra la orden. */
function coberturasDe(factura: ComprobanteProveedor, { reparto }: GrupoDeImputacion): CoberturaLineaFactura[] {
  return factura.lineas
    .getItems()
    .map((linea) =>
      esDeServicio(linea)
        ? CoberturaLineaFactura.CUBIERTA
        : coberturaDe(factura, linea, reparto.lineas.get(linea.id)!),
    );
}

/**
 * Estado de cada factura del grupo que todavía no se imputó: OBSERVADO si alguna línea factura más de lo que puede
 * llegar e IMPUTADO si todas están cubiertas. Mientras haya una OBSERVADA, las demás esperan en PENDIENTE. Devuelve las
 * que se imputaron.
 */
function imputarGrupo(grupo: GrupoDeImputacion): ComprobanteProveedor[] {
  const abiertas = grupo.facturas
    .filter((factura) => factura.estado !== EstadoComprobanteProveedor.IMPUTADO)
    .map((factura) => ({ factura, coberturas: coberturasDe(factura, grupo) }));
  const excede = ({ coberturas }: (typeof abiertas)[number]) => coberturas.includes(CoberturaLineaFactura.EXCEDE);
  const hayObservada = abiertas.some(excede);

  const imputadas: ComprobanteProveedor[] = [];
  for (const abierta of abiertas) {
    const cubierta = abierta.coberturas.every((cobertura) => cobertura === CoberturaLineaFactura.CUBIERTA);
    if (excede(abierta)) abierta.factura.estado = EstadoComprobanteProveedor.OBSERVADO;
    else if (!hayObservada && cubierta) {
      abierta.factura.estado = EstadoComprobanteProveedor.IMPUTADO;
      imputadas.push(abierta.factura);
    } else abierta.factura.estado = EstadoComprobanteProveedor.PENDIENTE;
  }
  return imputadas;
}

export const imputacionService = {
  /**
   * Recalcula los grupos que contienen esos documentos. Lo llaman el registro de una factura, de una nota de crédito y de
   * una recepción contra facturas, y la anulación de un comprobante.
   */
  async recalcular(semilla: { facturas?: readonly number[]; recepciones?: readonly number[] }): Promise<void> {
    // El cálculo relee los documentos: lo pendiente de guardar tiene que estar en la base
    await em().flush();
    for (const grupo of await gruposDe(semilla)) {
      // Al quedar IMPUTADA, la factura genera sus compromisos de pago
      for (const factura of imputarGrupo(grupo)) compromisosPagoService.generar(factura);
    }
    await em().flush();
  },

  /** Recalcula los grupos de las facturas de una orden: al cerrarse con faltante, deja de esperar mercadería. */
  async recalcularOrden(ordenId: number): Promise<void> {
    await em().flush();
    const facturas = await em().find(ComprobanteProveedor, {
      tipo: TipoComprobanteProveedor.FACTURA,
      estado: { $ne: EstadoComprobanteProveedor.ANULADO },
      lineas: { lineaOrden: { orden: ordenId } },
    });
    await imputacionService.recalcular({ facturas: facturas.map((factura) => factura.id) });
  },

  /** Recalcula los grupos de los remitos de una línea de orden: lo que libera una reposición cambia lo facturable. */
  async recalcularLineaDeOrden(lineaOrdenId: number): Promise<void> {
    await em().flush();
    const recepciones = await em().find(RecepcionMercaderia, { lineas: { lineaOrden: lineaOrdenId } });
    await imputacionService.recalcular({ recepciones: recepciones.map((recepcion) => recepcion.id) });
  },
};
