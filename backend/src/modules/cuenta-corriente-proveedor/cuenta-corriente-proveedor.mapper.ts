import { centavosAMonto } from '../../shared/dinero';
import { TipoComprobanteProveedor } from '../comprobantes-proveedor/comprobante-proveedor.entity';
import { referenciaDeComprobante } from '../comprobantes-proveedor/comprobante-referencia';
import { CompromisoPagoMapper, identificadorDe } from '../compromisos-pago/compromisos-pago.mapper';
import {
  TipoMovimientoCuenta,
  type CuentaCorrienteProveedorDto,
  type MovimientoDeCuentaDto,
} from './cuenta-corriente-proveedor.dto';
import type { CuentaCorrienteProveedor, MovimientoDeCuenta } from './cuenta-corriente-proveedor.service';

function movimiento(m: MovimientoDeCuenta): MovimientoDeCuentaDto {
  if ('pago' in m) {
    return {
      tipo: TipoMovimientoCuenta.PAGO,
      fecha: m.fecha,
      descripcion: identificadorDe(m.pago.compromiso),
      importe: centavosAMonto(m.pago.montoPagado),
      comprobante: null,
      compromisoId: m.pago.compromiso.id,
      montoSaldoAFavor: centavosAMonto(m.pago.montoSaldoAFavor),
      montoInteresMora: centavosAMonto(m.pago.montoInteresMora),
    };
  }
  const referencia = referenciaDeComprobante(m.comprobante);
  return {
    tipo:
      m.comprobante.tipo === TipoComprobanteProveedor.FACTURA
        ? TipoMovimientoCuenta.FACTURA
        : TipoMovimientoCuenta.NOTA_CREDITO,
    fecha: m.fecha,
    descripcion: referencia.denominacion,
    importe: centavosAMonto(m.comprobante.importeTotal),
    comprobante: referencia,
    compromisoId: null,
    montoSaldoAFavor: null,
    montoInteresMora: null,
  };
}

export const CuentaCorrienteProveedorMapper = {
  detalle: (c: CuentaCorrienteProveedor): CuentaCorrienteProveedorDto => ({
    proveedorId: c.proveedor.id,
    proveedor: c.proveedor.razonSocial,
    cuitProveedor: c.proveedor.cuit,
    saldoDeudor: centavosAMonto(c.saldoDeudor),
    saldoAFavor: centavosAMonto(c.saldoAFavor),
    interesAcumuladoMora: centavosAMonto(c.interesAcumulado),
    antiguedadDeudaDias: c.antiguedadDeudaDias,
    cantidadComprobantesVencidos: c.comprobantesVencidos,
    facturas: c.facturas.map(({ factura, pendiente, compromisos }) => ({
      ...referenciaDeComprobante(factura),
      importeTotal: centavosAMonto(factura.importeTotal),
      montoPendiente: centavosAMonto(pendiente),
      compromisos: compromisos.map(CompromisoPagoMapper.fila),
    })),
    movimientos: c.movimientos.map(movimiento),
  }),
};
