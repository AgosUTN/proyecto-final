import { centavosAMonto } from '../../shared/dinero';
import { CompromisoPagoMapper } from '../compromisos-pago/compromisos-pago.mapper';
import type { OrdenCompra } from '../ordenes-compra/orden-compra.entity';
import { resumenDeVariante } from '../productos/variante-resumen';
import { referenciaDeRecepcion } from '../recepciones/recepcion-referencia';
import { EstadoComprobanteProveedor, type ComprobanteProveedor } from './comprobante-proveedor.entity';
import { referenciaDeComprobante } from './comprobante-referencia';
import type {
  ComprobanteProveedorDetalleDto,
  ComprobanteProveedorFilaDto,
  IncidenciaPorAcreditarDto,
  LineaComprobanteProveedorDto,
  LineaPorFacturarDto,
  OrdenDeComprobanteDto,
  OrdenDeFacturaDto,
  OrdenPorFacturarDto,
  PropuestaFacturaDto,
  RemitoPorFacturarDto,
} from './comprobantes-proveedor.dto';
import type { IncidenciaPorAcreditar } from './comprobantes-proveedor.incidencias';
import {
  ordenDe,
  type DetalleComprobante,
  type LineaPorFacturar,
  type OrdenPorFacturar,
  type PropuestaDeFactura,
  type RemitoConLineas,
} from './comprobantes-proveedor.service';
import type { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

const orden = (o: OrdenCompra): OrdenDeComprobanteDto => ({ id: o.id, numeroOrden: o.numeroOrden, estado: o.estado });

/** Diferencia del precio contra el de la orden, en porcentaje con dos decimales. */
function desvio(precio: number, precioOrden: number): number {
  return Math.round(((precio - precioOrden) / precioOrden) * 10_000) / 100;
}

/** Requiere `variante.producto`, `lineaOrden` y `lineaRecepcion.recepcion` cargados. */
function linea(l: LineaComprobanteProveedor, detalle: DetalleComprobante): LineaComprobanteProveedorDto {
  const imputacion = detalle.imputaciones.get(l.id);
  const precioOrden = l.lineaOrden?.precioUnitario ?? null;
  return {
    id: l.id,
    lineaOrdenId: l.lineaOrden?.id ?? null,
    ...resumenDeVariante(l.variante),
    tipo: l.variante.producto.tipo,
    cantidad: l.cantidad,
    precioUnitario: centavosAMonto(l.precioUnitario),
    subtotal: centavosAMonto(l.subtotal),
    precioOrden: precioOrden === null ? null : centavosAMonto(precioOrden),
    desvioPrecio: precioOrden === null || l.cantidad === 0 ? null : desvio(l.precioUnitario, precioOrden),
    cantidadAcreditada: detalle.acreditadas.get(l.id) ?? 0,
    incidencia: l.lineaRecepcion
      ? {
          lineaRecepcionId: l.lineaRecepcion.id,
          recepcionId: l.lineaRecepcion.recepcion.id,
          numeroRemito: l.lineaRecepcion.recepcion.numeroRemitoProveedor,
        }
      : null,
    imputacion: imputacion
      ? {
          facturado: imputacion.facturado,
          remitos: imputacion.remitos,
          diferencia: imputacion.remitos === null ? 0 : imputacion.facturado - imputacion.remitos,
          cobertura: imputacion.cobertura,
        }
      : null,
  };
}

function incidencia({ linea: l, lineaFactura, unidades }: IncidenciaPorAcreditar): IncidenciaPorAcreditarDto {
  return {
    lineaRecepcionId: l.id,
    recepcionId: l.recepcion.id,
    numeroRemito: l.recepcion.numeroRemitoProveedor,
    lineaFacturaId: lineaFactura.id,
    codigoSku: l.variante.codigoSku,
    producto: l.variante.producto.nombre,
    estadoProducto: l.estadoProducto,
    unidades,
  };
}

/** Requiere `proveedor` y `lineas.lineaOrden.orden` cargados; el detalle, lo de `obtener`. */
export const ComprobanteProveedorMapper = {
  fila: (c: ComprobanteProveedor): ComprobanteProveedorFilaDto => {
    const propia = ordenDe(c);
    return {
      ...referenciaDeComprobante(c),
      proveedorId: c.proveedor.id,
      proveedor: c.proveedor.razonSocial,
      orden: propia ? orden(propia) : null,
      importeTotal: centavosAMonto(c.importeTotal),
    };
  },

  detalle: (detalle: DetalleComprobante): ComprobanteProveedorDetalleDto => {
    const { comprobante: c, notas, acreditable, incidencias } = detalle;
    return {
      ...ComprobanteProveedorMapper.fila(c),
      letra: c.letra,
      puntoVenta: c.puntoVenta,
      numero: c.numero,
      cuitProveedor: c.proveedor.cuit,
      cae: c.cae ?? null,
      fechaVencimientoCae: c.fechaVencimientoCae ?? null,
      importeNeto: centavosAMonto(c.importeNeto),
      importeIva: centavosAMonto(c.importeIva),
      importeExento: centavosAMonto(c.importeExento),
      importePercepciones: centavosAMonto(c.importePercepciones),
      registrador: c.usuarioRegistro.nombreUsuario,
      fechaRegistro: c.fechaCreacion.toISOString(),
      aprobador: c.usuarioAprobacion?.nombreUsuario ?? null,
      fechaAprobacion: c.fechaAprobacion?.toISOString() ?? null,
      motivoAprobacion: c.motivoAprobacion ?? null,
      tieneArchivo: Boolean(c.archivo),
      consumeOrden: c.orden != null,
      recepciones: c.recepciones.getItems().map(referenciaDeRecepcion),
      condicion: c.condicionPago
        ? {
            id: c.condicionPago.id,
            nombre: c.condicionPago.nombre,
            cantidadCuotas: c.cantidadCuotas!,
            diasPrimeraCuota: c.diasPrimeraCuota!,
            diasEntreCuotas: c.diasEntreCuotas!,
            tasaInteresMoraAnual: c.tasaInteresMoraAnual!,
          }
        : null,
      facturaOriginal: c.facturaOriginal ? referenciaDeComprobante(c.facturaOriginal) : null,
      notasCredito: notas.map((nota) => ({
        ...referenciaDeComprobante(nota),
        importeTotal: centavosAMonto(nota.importeTotal),
      })),
      importeAcreditable: centavosAMonto(acreditable),
      lineas: c.lineas.getItems().map((l) => linea(l, detalle)),
      compromisos: detalle.compromisos.map(CompromisoPagoMapper.fila),
      anulable: c.estado !== EstadoComprobanteProveedor.ANULADO && detalle.impedimento === null,
      impedimentoAnulacion: detalle.impedimento,
      incidenciasPorAcreditar: incidencias.map(incidencia),
    };
  },
};

/** Requiere `condicionPago` cargada. */
function ordenDeFactura(o: OrdenCompra): OrdenDeFacturaDto {
  return {
    ...orden(o),
    fechaEmision: o.fechaEmision,
    condicionPagoId: o.condicionPago.id,
    condicionPago: o.condicionPago.nombre,
    cantidadCuotas: o.cantidadCuotas,
    diasPrimeraCuota: o.diasPrimeraCuota,
    diasEntreCuotas: o.diasEntreCuotas,
    tasaInteresMoraAnual: o.tasaInteresMoraAnual,
  };
}

function lineaPorFacturar(l: LineaPorFacturar): LineaPorFacturarDto {
  return {
    lineaOrdenId: l.lineaOrden?.id ?? null,
    ...resumenDeVariante(l.variante),
    pendiente: l.pendiente,
    maximo: l.maximo,
    precioUnitario: l.lineaOrden ? centavosAMonto(l.lineaOrden.precioUnitario) : null,
    precioMaximo: l.precioMaximo === null ? null : centavosAMonto(l.precioMaximo),
  };
}

/** Documentos que puede invocar una factura. */
export const PorFacturarMapper = {
  orden: ({ orden: o, lineas }: OrdenPorFacturar): OrdenPorFacturarDto => ({
    ...ordenDeFactura(o),
    // Todas las líneas son del mismo tipo: rige el de la primera
    tipo: lineas[0]!.variante.producto.tipo,
    lineas: lineas.map(lineaPorFacturar),
  }),

  remito: ({ recepcion, ordenes, lineas }: RemitoConLineas): RemitoPorFacturarDto => ({
    ...referenciaDeRecepcion(recepcion),
    ordenes: ordenes.map(ordenDeFactura),
    lineas: lineas.map((l) => ({ ...lineaPorFacturar(l), ordenId: l.lineaOrden?.orden.id ?? null })),
  }),

  propuesta: (p: PropuestaDeFactura): PropuestaFacturaDto => ({
    letra: p.letra,
    toleranciaTotal: p.toleranciaTotal,
    tasaInteresMoraAnual: p.tasaInteresMoraAnual,
    condicionPago: p.condicionPago
      ? {
          id: p.condicionPago.id,
          nombre: p.condicionPago.nombre,
          cantidadCuotas: p.condicionPago.cantidadCuotas,
          diasPrimeraCuota: p.condicionPago.diasPrimeraCuota,
          diasEntreCuotas: p.condicionPago.diasEntreCuotas,
          activo: p.condicionPago.activo,
        }
      : null,
  }),
};
