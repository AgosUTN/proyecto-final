import { em } from '../../shared/db/orm';
import { ApiError } from '../../shared/http/api-error';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import { compromisosPagoService } from '../compromisos-pago/compromisos-pago.service';
import { ordenesCompraService } from '../ordenes-compra/ordenes-compra.service';
import { proveedoresService } from '../proveedores/proveedores.service';
import {
  ComprobanteProveedor,
  EstadoComprobanteProveedor,
  ImpedimentoAnulacion,
  TipoComprobanteProveedor,
} from './comprobante-proveedor.entity';
import { ERRORES } from './comprobantes-proveedor.errors';
import { llegoPrimero } from './comprobantes-proveedor.grupos';
import { imputacionService } from './comprobantes-proveedor.imputacion';
import { saldoAFavorDisponible } from './comprobantes-proveedor.saldo';

const ERROR_DE: Record<ImpedimentoAnulacion, (typeof ERRORES)[keyof typeof ERRORES]> = {
  [ImpedimentoAnulacion.CON_PAGOS]: ERRORES.CON_PAGOS,
  [ImpedimentoAnulacion.CON_NOTAS]: ERRORES.CON_NOTAS,
  [ImpedimentoAnulacion.CON_REMITOS]: ERRORES.CON_REMITOS,
  [ImpedimentoAnulacion.SALDO_UTILIZADO]: ERRORES.SALDO_UTILIZADO,
};

/**
 * Lo que impide anular un comprobante, o `null` si puede anularse. Lo usan la ficha y la anulación. Requiere `orden` y
 * `recepciones` cargados. Un comprobante ya anulado se controla aparte.
 */
export async function impedimentoDeAnulacion(comprobante: ComprobanteProveedor): Promise<ImpedimentoAnulacion | null> {
  if (comprobante.tipo === TipoComprobanteProveedor.NOTA_CREDITO) {
    const disponible = await saldoAFavorDisponible(comprobante.proveedor.id);
    return disponible < comprobante.importeTotal ? ImpedimentoAnulacion.SALDO_UTILIZADO : null;
  }
  if (await compromisosPagoService.tienePagos(comprobante.id)) return ImpedimentoAnulacion.CON_PAGOS;
  const notas = await em().count(ComprobanteProveedor, {
    facturaOriginal: comprobante.id,
    estado: { $ne: EstadoComprobanteProveedor.ANULADO },
  });
  if (notas > 0) return ImpedimentoAnulacion.CON_NOTAS;
  // Los remitos que la propia factura invocó ya consumieron la orden: no la impiden
  return llegoPrimero(comprobante) && comprobante.recepciones.length > 0 ? ImpedimentoAnulacion.CON_REMITOS : null;
}

/**
 * Anulación dentro de su transacción. Una factura elimina sus compromisos y libera lo que consumió de su orden y los
 * remitos que había invocado; una nota de crédito devuelve a su factura las unidades acreditadas. En ambos casos se recalcula la imputación del grupo.
 */
export async function anularComprobante(id: number): Promise<void> {
  const { proveedor } = await buscarOFallar(ComprobanteProveedor, id);
  // El proveedor, antes que las demás filas: después, el comprobante se vuelve a leer con lo último confirmado
  await proveedoresService.bloquear(proveedor.id);
  const comprobante = (await buscarOFallar(ComprobanteProveedor, id, {
    populate: ['orden', 'recepciones', 'facturaOriginal'],
    refresh: true,
  })) as ComprobanteProveedor;
  if (comprobante.estado === EstadoComprobanteProveedor.ANULADO) throw new ApiError(ERRORES.YA_ANULADO);
  const impedimento = await impedimentoDeAnulacion(comprobante);
  if (impedimento) throw new ApiError(ERROR_DE[impedimento]);

  // La orden, bloqueada como en el registro: otra factura no puede consumir a la vez lo que esta libera
  const ordenId = comprobante.orden?.id ?? null;
  if (ordenId !== null) await ordenesCompraService.paraRecibir([ordenId]);
  comprobante.estado = EstadoComprobanteProveedor.ANULADO;
  await compromisosPagoService.eliminarDeFactura(id);
  await em().flush();
  if (ordenId !== null) await ordenesCompraService.actualizarServicios(ordenId);

  await imputacionService.recalcular(
    comprobante.facturaOriginal
      ? { facturas: [comprobante.facturaOriginal.id] }
      : { recepciones: comprobante.recepciones.getItems().map((recepcion) => recepcion.id) },
  );
}
