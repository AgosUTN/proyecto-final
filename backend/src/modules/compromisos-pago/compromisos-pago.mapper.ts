import { centavosAMonto } from '../../shared/dinero';
import { referenciaDeComprobante } from '../comprobantes-proveedor/comprobante-referencia';
import { denominacionDe } from '../comprobantes-proveedor/comprobantes-proveedor.denominacion';
import type { CompromisoPagoDetalleDto, CompromisoPagoFilaDto } from './compromisos-pago.dto';
import type { CompromisoConSituacion, DetalleCompromiso } from './compromisos-pago.service';

export const CompromisoPagoMapper = {
  /** Requiere `factura.proveedor` cargados. */
  fila: ({ compromiso: c, ...situacion }: CompromisoConSituacion): CompromisoPagoFilaDto => {
    const factura = denominacionDe(c.factura);
    const cantidadCuotas = c.factura.cantidadCuotas!;
    return {
      id: c.id,
      identificador: `${factura} · ${c.numeroCuota}/${cantidadCuotas}`,
      numeroCuota: c.numeroCuota,
      cantidadCuotas,
      facturaId: c.factura.id,
      factura,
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
    };
  },

  detalle: ({ historial, ...situacion }: DetalleCompromiso): CompromisoPagoDetalleDto => {
    const { compromiso: c } = situacion;
    return {
      ...CompromisoPagoMapper.fila(situacion),
      cuitProveedor: c.factura.proveedor.cuit,
      facturaOrigen: { ...referenciaDeComprobante(c.factura), importeTotal: centavosAMonto(c.factura.importeTotal) },
      plazoPagoDias: c.plazoPagoDias,
      tasaInteresMoraAnual: Number(c.tasaInteresMoraAnual),
      motivoReclamo: c.motivoReclamo ?? null,
      historial: historial.map((movimiento) => ({ ...movimiento, fechaHora: movimiento.fechaHora.toISOString() })),
    };
  },
};
