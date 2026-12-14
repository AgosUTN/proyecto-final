import type { DescuentoVigente } from '../../shared/db/descuentos';
import { centavosAMonto } from '../../shared/dinero';
import { mapearDireccion } from '../../shared/direccion';
import { diaEnArgentina } from '../../shared/fecha';
import { TipoComprobante, type Comprobante } from '../comprobantes/comprobante.entity';
import { tieneReintegroPendiente, type NotaCredito } from '../comprobantes/nota-credito.entity';
import { devueltasPorLinea } from '../comprobantes/notas-credito.consultas';
import { saldoDe } from '../comprobantes/notas-credito.reglas';
import { denominacionDeComprobante, numeroDeComprobante } from '../comprobantes/numero-comprobante';
import type { Usuario } from '../usuarios/usuario.entity';
import { cobradoDeCuota, saldoDeCuota, type Cuota } from './cuota.entity';
import type { EdicionVenta } from './edicion-venta.entity';
import type { LineaVenta } from './linea-venta.entity';
import { numeroDeVenta } from './numero-venta';
import { EstadoVenta, lineasDe, type Venta } from './venta.entity';
import { impedimentosDe } from './ventas-edicion.externos';
import { arrepentimientoDe } from './ventas.arrepentimiento';
import { diferenciaDeCobro, situacionDeEdicion } from './ventas-edicion.reglas';
import { imagenDelCobro } from './ventas.qr';
import type { SituacionDeCredito } from './ventas-mayoristas.service';
import type {
  CuentaCorrienteDto,
  DescuentoVigenteDto,
  VendedorDto,
  VentaDetalleDto,
  VentaFilaDto,
} from './ventas.dto';

type LineaDto = VentaDetalleDto['lineas'][number];
type CuotaDto = VentaDetalleDto['cuotas'][number];
type ComprobanteDto = VentaDetalleDto['comprobantes'][number];

/** Requiere `variante` y `variante.producto` cargados. */
function linea(l: LineaVenta, cantidadDevuelta: number): LineaDto {
  return {
    id: l.id,
    varianteId: l.variante.id,
    productoId: l.variante.producto.id,
    producto: l.variante.producto.nombre,
    codigoSku: l.variante.codigoSku,
    color: l.variante.color ?? null,
    material: l.variante.material ?? null,
    tamanio: l.variante.tamanio ?? null,
    cantidad: l.cantidad,
    precioUnitarioVendido: centavosAMonto(l.precioUnitarioVendido),
    descuentoAplicado: l.descuentoAplicado,
    subtotal: centavosAMonto(l.subtotal),
    alicuotaIva: l.alicuotaIva,
    estado: l.estado,
    cantidadDevuelta,
  };
}

/** RNS-CUO-04: el pago y el vencimiento de una cuota se infieren de sus fechas. */
function cuota(c: Cuota, hoy: string): CuotaDto {
  return {
    id: c.id,
    numeroCuota: c.numeroCuota,
    importe: centavosAMonto(c.importe),
    importeCobrado: centavosAMonto(cobradoDeCuota(c)),
    importeAcreditado: centavosAMonto(c.importeAcreditado),
    saldo: centavosAMonto(saldoDeCuota(c)),
    fechaVencimiento: c.fechaVencimiento,
    fechaPago: c.fechaPago?.toISOString() ?? null,
    vencida: !c.fechaPago && c.fechaVencimiento < hoy,
  };
}

function edicion(e: EdicionVenta): VentaDetalleDto['ediciones'][number] {
  return {
    id: e.id,
    fecha: e.fecha.toISOString(),
    usuario: e.usuario.nombreUsuario,
    motivo: e.motivo,
    totalAnterior: centavosAMonto(e.totalAnterior),
    totalNuevo: centavosAMonto(e.totalNuevo),
    cambios: e.cambios,
  };
}

function notaCredito(n: NotaCredito): ComprobanteDto['notaCredito'] {
  return {
    clase: n.clase,
    motivo: n.motivo,
    detalle: n.detalle ?? null,
    usuario: n.usuario.nombreUsuario,
    importeReintegro: centavosAMonto(n.importeReintegro),
    formaReintegro: n.formaReintegro ?? null,
    fechaReintegro: n.fechaReintegro?.toISOString() ?? null,
    reintegroPendiente: tieneReintegroPendiente(n),
  };
}

function comprobante(c: Comprobante, todos: readonly Comprobante[]): ComprobanteDto {
  return {
    id: c.id,
    tipo: c.tipo,
    letra: c.letra,
    numeroCompleto: numeroDeComprobante(c.puntoVenta, c.numero),
    denominacion: denominacionDeComprobante(c),
    fechaEmision: c.fechaEmision.toISOString(),
    importeTotal: centavosAMonto(c.importeTotal),
    tipoAutorizacion: c.tipoAutorizacion ?? null,
    codigoAutorizacion: c.codigoAutorizacion ?? null,
    motivoRechazoAutorizacion: c.motivoRechazoAutorizacion ?? null,
    comprobanteOriginalId: c.comprobanteOriginal?.id ?? null,
    saldo: c.tipo === TipoComprobante.NOTA_CREDITO ? null : centavosAMonto(saldoDe(c, todos)),
    notaCredito: c.notaCredito ? notaCredito(c.notaCredito) : null,
  };
}

/** Cuenta corriente de un cliente mayorista. Requiere la venta de cada cuota pendiente con sus cuotas cargadas. */
export function mapearCuentaCorriente(s: SituacionDeCredito): CuentaCorrienteDto {
  const hoy = diaEnArgentina();
  return {
    clienteMayoristaId: s.cliente.id,
    razonSocial: s.cliente.razonSocial,
    cuit: s.cliente.cuit,
    activo: s.cliente.activo,
    condicionIva: s.cliente.condicionIva ?? null,
    plazoPagoDefault: s.cliente.plazoPagoDefault,
    limiteCredito: centavosAMonto(s.cliente.limiteCredito),
    deuda: centavosAMonto(s.deuda),
    creditoDisponible: centavosAMonto(s.creditoDisponible),
    suspendido: s.suspendido,
    cuotasPendientes: s.cuotasPendientes.map((c) => {
      const { fechaPago: _fechaPago, ...datos } = cuota(c, hoy);
      return { ...datos, ventaId: c.venta.id, venta: numeroDeVenta(c.venta.id), cuotasDeLaVenta: c.venta.cuotas.count() };
    }),
  };
}

/** Requiere `canal`, `medioPago`, `vendedor`, `clienteMayorista` y `lineas` cargados; el detalle, además, las cuotas, los
 * comprobantes y las ediciones. */
export const VentaMapper = {
  vendedor: (u: Usuario): VendedorDto => ({ id: u.id, nombreUsuario: u.nombreUsuario }),

  descuentoVigente: (
    linea: { varianteId: number; cantidad: number },
    descuento: DescuentoVigente | null,
  ): DescuentoVigenteDto => ({
    varianteId: linea.varianteId,
    cantidad: linea.cantidad,
    descuento: descuento && { nombre: descuento.nombre, porcentaje: descuento.porcentaje },
  }),

  fila: (v: Venta): VentaFilaDto => ({
    id: v.id,
    numero: numeroDeVenta(v.id),
    fecha: v.fechaVenta.toISOString(),
    estado: v.estado,
    estadoFacturacion: v.estadoFacturacion,
    canal: v.canal.nombre,
    medioPago: v.medioPago.nombre,
    totalNeto: centavosAMonto(v.totalNeto),
    unidades: lineasDe(v).reduce((total, l) => total + l.cantidad, 0),
    vendedor: v.vendedor?.nombreUsuario ?? null,
    cliente: v.clienteMayorista?.razonSocial ?? v.razonSocialReceptor ?? null,
    motivoRechazoFactura: v.motivoRechazoFactura ?? null,
  }),

  /** Asíncrono porque genera la imagen del código QR del cobro en proceso. */
  detalle: async (v: Venta): Promise<VentaDetalleDto> => {
    const hoy = diaEnArgentina();
    const cuotas = v.cuotas.getItems();
    const enCobro =
      v.estado === EstadoVenta.PENDIENTE ? cuotas.find((c) => !!c.referenciaPagoExterna && !c.fechaPago) : undefined;
    const situacion = situacionDeEdicion(v);
    const comprobantes = [...v.comprobantes.getItems()].sort((a, b) => a.id - b.id);
    const notas = comprobantes.flatMap((c) => (c.notaCredito ? [c.notaCredito] : []));
    // Las de los dos caminos: notas directas y devoluciones procesadas
    const devueltas = impedimentosDe(v).devueltas ?? devueltasPorLinea(notas);
    return {
      ...VentaMapper.fila(v),
      totalBruto: centavosAMonto(v.totalBruto),
      totalDescuentos: centavosAMonto(v.totalDescuentos),
      totalImpuestos: centavosAMonto(v.totalImpuestos),
      totalEnvio: centavosAMonto(v.totalEnvio),
      // Con precios que incluyen el IVA, el total no lo suma (decisiones de implementación, VENTA)
      preciosIncluyenIva: v.totalNeto === v.totalBruto - v.totalDescuentos + v.totalEnvio,
      cobroEnProceso: !!enCobro,
      cobro: enCobro
        ? {
            qr: enCobro.codigoQrCobro ? await imagenDelCobro(enCobro.codigoQrCobro) : null,
            vencimiento: enCobro.vencimientoCobro?.toISOString() ?? null,
          }
        : null,
      receptor: {
        cuit: v.cuitReceptor ?? null,
        razonSocial: v.razonSocialReceptor ?? null,
        condicionIva: v.condicionIvaReceptor ?? null,
        tipoDocumento: v.tipoDocumentoReceptor ?? null,
        numeroDocumento: v.numeroDocumentoReceptor ?? null,
        domicilio: v.domicilioReceptor ?? null,
      },
      entrega:
        v.nombreDestinatario && v.direccionDestino
          ? {
              nombreDestinatario: v.nombreDestinatario,
              telefonoContacto: v.telefonoContacto ?? null,
              direccion: mapearDireccion(v.direccionDestino),
              emailDestinatario: v.emailDestinatario ?? null,
              tipoDocumento: v.tipoDocumentoDestinatario ?? null,
              numeroDocumento: v.numeroDocumentoDestinatario ?? null,
            }
          : null,
      arrepentimiento: arrepentimientoDe(v, impedimentosDe(v).entregaDelPedido),
      clienteMayoristaId: v.clienteMayorista?.id ?? null,
      lineas: lineasDe(v).map((l) => linea(l, devueltas.get(l.id) ?? 0)),
      cuotas: [...cuotas].sort((a, b) => a.numeroCuota - b.numeroCuota).map((c) => cuota(c, hoy)),
      comprobantes: comprobantes.map((c) => comprobante(c, comprobantes)),
      cobrado: centavosAMonto(cuotas.reduce((total, c) => total + cobradoDeCuota(c), 0)),
      reintegrado: centavosAMonto(notas.reduce((total, n) => total + (n.fechaReintegro ? n.importeReintegro : 0), 0)),
      diferenciaDeCobro: centavosAMonto(diferenciaDeCobro(v)),
      version: v.ediciones.count(),
      edicion: {
        editable: situacion.motivo === null,
        motivo: situacion.motivo,
        hasta: situacion.hasta?.toISOString() ?? null,
      },
      // La más reciente primero
      ediciones: [...v.ediciones.getItems()].sort((a, b) => b.id - a.id).map(edicion),
    };
  },
};
