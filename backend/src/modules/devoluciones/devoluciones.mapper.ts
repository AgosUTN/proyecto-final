import { centavosAMonto } from '../../shared/dinero';
import { denominacionDeComprobante } from '../comprobantes/numero-comprobante';
import type { LineaVenta } from '../ventas/linea-venta.entity';
import { numeroDeVenta } from '../ventas/numero-venta';
import type { Venta } from '../ventas/venta.entity';
import { type Devolucion, MOTIVOS_IMPUTABLES, MetodoDevolucion, numeroDeDevolucion } from './devolucion.entity';
import type {
  DevolucionDetalleDto,
  DevolucionFilaDto,
  VentaDevolvibleDto,
  VentaParaDevolverDto,
} from './devoluciones.dto';
import { saldoPendienteDe, type VentaParaDevolver } from './devoluciones.service';

function variante(linea: LineaVenta) {
  const v = linea.variante;
  return {
    varianteId: v.id,
    producto: v.producto.nombre,
    codigoSku: v.codigoSku,
    color: v.color ?? null,
    material: v.material ?? null,
    tamanio: v.tamanio ?? null,
  };
}

/** Métodos que admite la venta: el procesador, solo si la cobró (decisiones de implementación, DEVOLUCIÓN). */
function metodosDe(venta: Venta): MetodoDevolucion[] {
  const conProcesador =
    venta.medioPago.requiereProcesamiento && venta.cuotas.getItems().some((cuota) => cuota.referenciaPagoExterna);
  return [
    MetodoDevolucion.DINERO_EFECTIVO,
    MetodoDevolucion.TRANSFERENCIA_BANCARIA,
    ...(conProcesador ? [MetodoDevolucion.REINTEGRO_PROCESADOR] : []),
  ];
}

export const DevolucionMapper = {
  fila: (d: Devolucion): DevolucionFilaDto => ({
    id: d.id,
    numero: numeroDeDevolucion(d.id),
    ventaId: d.lineaVenta.venta.id,
    venta: numeroDeVenta(d.lineaVenta.venta.id),
    ...variante(d.lineaVenta),
    cantidadDevuelta: d.cantidadDevuelta,
    motivo: d.motivo,
    estado: d.estado,
    fechaDevolucion: d.fechaDevolucion.toISOString(),
    importeReembolso: centavosAMonto(d.importeReembolso),
    importeEnvioReembolsado: centavosAMonto(d.importeEnvioReembolsado),
  }),

  /** Requiere la venta con su canal, su medio de pago, su cliente y sus cuotas, y la evaluación con su usuario. */
  detalle: (d: Devolucion): DevolucionDetalleDto => {
    const venta = d.lineaVenta.venta;
    const total = d.importeReembolso + d.importeEnvioReembolsado;
    const imputado =
      d.comprobante || d.fechaProcesamiento ? d.importeImputadoCuotas : Math.min(total, saldoPendienteDe(venta));
    const evaluacion = d.evaluacion ?? null;
    return {
      ...DevolucionMapper.fila(d),
      canal: venta.canal.nombre,
      estadoVenta: venta.estado,
      estadoFacturacion: venta.estadoFacturacion,
      fechaVenta: venta.fechaVenta.toISOString(),
      clienteMayorista: venta.clienteMayorista?.razonSocial ?? null,
      cantidadVendida: d.lineaVenta.cantidad,
      precioUnitarioReembolso: centavosAMonto(d.precioUnitarioReembolso),
      metodoDevolucion: d.metodoDevolucion,
      metodosDisponibles: metodosDe(venta),
      importeImputadoCuotas: centavosAMonto(imputado),
      evaluacion: evaluacion && {
        devolucionAprobada: evaluacion.devolucionAprobada,
        reembolsaEnvio: evaluacion.reembolsaEnvio,
        observaciones: evaluacion.observaciones ?? null,
        fechaEvaluacion: evaluacion.fechaEvaluacion.toISOString(),
        evaluador: evaluacion.usuario.nombreUsuario,
      },
      reembolsaEnvioPropuesto: venta.totalEnvio > 0 && MOTIVOS_IMPUTABLES.includes(d.motivo),
      totalEnvioVenta: centavosAMonto(venta.totalEnvio),
      aptoReingreso: d.aptoReingreso ?? null,
      observacionesRecepcion: d.observacionesRecepcion ?? null,
      referenciaReintegro: d.referenciaReintegro ?? null,
      fechaProcesamiento: d.fechaProcesamiento?.toISOString() ?? null,
      notaCredito: d.comprobante
        ? { id: d.comprobante.id, denominacion: denominacionDeComprobante(d.comprobante) }
        : null,
    };
  },

  ventaDevolvible: (v: Venta): VentaDevolvibleDto => ({
    id: v.id,
    numero: numeroDeVenta(v.id),
    fechaVenta: v.fechaVenta.toISOString(),
    canal: v.canal.nombre,
    cliente: v.clienteMayorista?.razonSocial ?? v.razonSocialReceptor ?? v.nombreDestinatario ?? null,
    totalNeto: centavosAMonto(v.totalNeto),
    estado: v.estado,
  }),

  paraDevolver: (p: VentaParaDevolver): VentaParaDevolverDto => ({
    ...DevolucionMapper.ventaDevolvible(p.venta),
    entrega: p.entrega,
    diasDesdeEntrega: p.diasDesdeEntrega,
    diasSinMotivo: p.diasSinMotivo,
    metodoInicial: p.metodoInicial,
    lineas: p.lineas.map((l) => ({
      lineaVentaId: l.linea.id,
      ...variante(l.linea),
      cantidad: l.linea.cantidad,
      subtotal: centavosAMonto(l.linea.subtotal),
      solicitada: l.solicitada,
      devolvible: l.devolvible,
    })),
  }),
};
