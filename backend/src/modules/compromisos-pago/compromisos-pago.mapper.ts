import { centavosAMonto } from '../../shared/dinero';
import { referenciaDeComprobante } from '../comprobantes-proveedor/comprobante-referencia';
import { denominacionDe } from '../comprobantes-proveedor/comprobantes-proveedor.denominacion';
import { metodosDe } from '../proveedores/proveedores.metodos';
import type { CompromisoPago } from './compromiso-pago.entity';
import type {
  CompromisoPagoDetalleDto,
  CompromisoPagoFilaDto,
  MoraCompromisoDto,
  PagoProveedorDto,
  VencimientosDto,
} from './compromisos-pago.dto';
import type { MoraDeCompromiso } from './compromisos-pago.pago';
import type { CompromisoConSituacion, DetalleCompromiso } from './compromisos-pago.service';
import type { AgendaDeVencimientos } from './compromisos-pago.vencimientos';
import type { PagoProveedor } from './pago-proveedor.entity';

/** Título a pagar: «FA-A 0001-00001234 · 2/3» (decisiones de implementación, COMPROMISO_PAGO). Requiere la factura. */
export function identificadorDe(c: CompromisoPago): string {
  return `${denominacionDe(c.factura)} · ${c.numeroCuota}/${c.factura.cantidadCuotas}`;
}

function pago(p: PagoProveedor): PagoProveedorDto {
  return {
    id: p.id,
    fechaPago: p.fechaPago,
    montoPagado: centavosAMonto(p.montoPagado),
    montoSaldoAFavor: centavosAMonto(p.montoSaldoAFavor),
    montoInteresMora: centavosAMonto(p.montoInteresMora),
    metodoPago: p.metodoPago ?? null,
    numeroComprobante: p.numeroComprobante ?? null,
    numeroCuentaBancaria: p.numeroCuentaBancaria ?? null,
    observaciones: p.observaciones ?? null,
    registrador: p.usuarioRegistro.nombreUsuario,
    fechaRegistro: p.fechaCreacion.toISOString(),
  };
}

export const CompromisoPagoMapper = {
  /** Requiere `factura.proveedor` cargados. */
  fila: ({ compromiso: c, ...situacion }: CompromisoConSituacion): CompromisoPagoFilaDto => ({
    id: c.id,
    identificador: identificadorDe(c),
    numeroCuota: c.numeroCuota,
    cantidadCuotas: c.factura.cantidadCuotas!,
    facturaId: c.factura.id,
    factura: denominacionDe(c.factura),
    proveedorId: c.factura.proveedor.id,
    proveedor: c.factura.proveedor.razonSocial,
    fechaVencimiento: c.fechaVencimiento,
    montoTotal: centavosAMonto(c.montoTotal),
    montoPendiente: centavosAMonto(situacion.pendiente),
    interesMora: centavosAMonto(situacion.interes),
    estado: c.estado,
    vencido: situacion.vencido,
    porVencer: situacion.porVencer,
    diasAtraso: situacion.diasAtraso,
  }),

  detalle: ({ historial, pago: pagado, saldoAFavor, ...situacion }: DetalleCompromiso): CompromisoPagoDetalleDto => {
    const { compromiso: c } = situacion;
    return {
      ...CompromisoPagoMapper.fila(situacion),
      cuitProveedor: c.factura.proveedor.cuit,
      facturaOrigen: { ...referenciaDeComprobante(c.factura), importeTotal: centavosAMonto(c.factura.importeTotal) },
      plazoPagoDias: c.plazoPagoDias,
      tasaInteresMoraAnual: Number(c.tasaInteresMoraAnual),
      motivoReclamo: c.motivoReclamo ?? null,
      metodosPago: metodosDe(c.factura.proveedor.metodosPago),
      saldoAFavor: centavosAMonto(saldoAFavor),
      pago: pagado ? pago(pagado) : null,
      historial: historial.map((movimiento) => ({ ...movimiento, fechaHora: movimiento.fechaHora.toISOString() })),
    };
  },

  mora: (m: MoraDeCompromiso): MoraCompromisoDto => ({
    fecha: m.fecha,
    diasAtraso: m.diasAtraso,
    interesMora: centavosAMonto(m.interes),
    total: centavosAMonto(m.total),
  }),

  vencimientos: ({ diasAnticipacion, dias }: AgendaDeVencimientos): VencimientosDto => ({
    diasAnticipacion,
    dias: dias.map((dia) => ({
      fecha: dia.fecha,
      vencido: dia.vencido,
      montoPendiente: centavosAMonto(dia.pendiente),
      interesMora: centavosAMonto(dia.interes),
      compromisos: dia.compromisos.map(CompromisoPagoMapper.fila),
    })),
  }),
};
