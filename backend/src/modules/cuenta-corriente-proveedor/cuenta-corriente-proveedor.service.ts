import { em } from '../../shared/db/orm';
import { diaEnArgentina } from '../../shared/fecha';
import { buscarOFallar } from '../../shared/http/buscar-o-fallar';
import {
  ComprobanteProveedor,
  EstadoComprobanteProveedor,
  TipoComprobanteProveedor,
} from '../comprobantes-proveedor/comprobante-proveedor.entity';
import { saldoAFavorDisponible } from '../comprobantes-proveedor/comprobantes-proveedor.saldo';
import { CompromisoPago } from '../compromisos-pago/compromiso-pago.entity';
import { diasDeAtraso } from '../compromisos-pago/compromisos-pago.cuotas';
import { conSituacion, type CompromisoConSituacion } from '../compromisos-pago/compromisos-pago.service';
import { PagoProveedor } from '../compromisos-pago/pago-proveedor.entity';
import { Proveedor } from '../proveedores/proveedor.entity';

export interface FacturaDeCuenta {
  factura: ComprobanteProveedor;
  pendiente: number;
  /** Vacío mientras la factura no está IMPUTADA. */
  compromisos: CompromisoConSituacion[];
}

/** Un comprobante o un pago, en el día en que modificó la cuenta. */
export type MovimientoDeCuenta =
  | { fecha: string; comprobante: ComprobanteProveedor }
  | { fecha: string; pago: PagoProveedor };

/** Importes en centavos. */
export interface CuentaCorrienteProveedor {
  proveedor: Proveedor;
  saldoDeudor: number;
  saldoAFavor: number;
  interesAcumulado: number;
  antiguedadDeudaDias: number;
  comprobantesVencidos: number;
  facturas: FacturaDeCuenta[];
  movimientos: MovimientoDeCuenta[];
}

const sumar = (valores: readonly number[]) => valores.reduce((total, valor) => total + valor, 0);

/**
 * Cuenta corriente de un proveedor (decisiones de implementación, CUENTA_CORRIENTE_PROVEEDOR). Se calcula con sus
 * comprobantes, sus compromisos y sus pagos: ningún saldo se guarda.
 */
export const cuentaCorrienteProveedorService = {
  async obtener(proveedorId: number): Promise<CuentaCorrienteProveedor> {
    const proveedor = await buscarOFallar(Proveedor, proveedorId);
    const comprobantes = await em().find(
      ComprobanteProveedor,
      { proveedor: proveedorId, estado: { $ne: EstadoComprobanteProveedor.ANULADO } },
      { orderBy: { fechaEmision: 'desc', id: 'desc' } },
    );
    const compromisos = await conSituacion(
      (await em().find(
        CompromisoPago,
        { factura: { proveedor: proveedorId } },
        { populate: ['factura.proveedor'], orderBy: { factura: 'asc', numeroCuota: 'asc' } },
      )) as CompromisoPago[],
    );
    const pagos = await em().find(
      PagoProveedor,
      { compromiso: { factura: { proveedor: proveedorId } } },
      { populate: ['compromiso.factura'], orderBy: { fechaPago: 'desc', id: 'desc' } },
    );

    const facturas = comprobantes
      .filter((comprobante) => comprobante.tipo === TipoComprobanteProveedor.FACTURA)
      .map((factura): FacturaDeCuenta => {
        const propios = compromisos.filter(({ compromiso }) => compromiso.factura.id === factura.id);
        return { factura, compromisos: propios, pendiente: sumar(propios.map(({ pendiente }) => pendiente)) };
      });
    const hoy = diaEnArgentina();
    const conDeuda = facturas.filter(({ pendiente }) => pendiente > 0);
    const saldoAFavor = await saldoAFavorDisponible(proveedorId);
    return {
      proveedor,
      saldoAFavor,
      saldoDeudor: sumar(compromisos.map(({ pendiente }) => pendiente)) - saldoAFavor,
      interesAcumulado: sumar(compromisos.map((c) => (c.vencido ? c.interes : 0))),
      antiguedadDeudaDias: Math.max(0, ...conDeuda.map(({ factura }) => diasDeAtraso(factura.fechaEmision, hoy))),
      comprobantesVencidos: conDeuda.filter((factura) => factura.compromisos.some(({ vencido }) => vencido)).length,
      facturas,
      // Lo más reciente primero; en un mismo día, los pagos antes que los comprobantes que cancelan
      movimientos: [
        ...pagos.map((pago): MovimientoDeCuenta => ({ fecha: pago.fechaPago, pago })),
        ...comprobantes.map((comprobante): MovimientoDeCuenta => ({ fecha: comprobante.fechaEmision, comprobante })),
      ].sort((a, b) => b.fecha.localeCompare(a.fecha)),
    };
  },
};
