import type { LineaOrdenCompra } from '../ordenes-compra/linea-orden-compra.entity';
import { EstadoOrdenCompra, type OrdenCompra } from '../ordenes-compra/orden-compra.entity';
import type { CapacidadLinea } from '../ordenes-compra/ordenes-compra.cantidades';
import type { OrdenParaRecibir } from '../ordenes-compra/ordenes-compra.service';
import type { ProductoVariante } from '../productos/producto-variante.entity';
import type { MovimientoStock } from '../stock/movimiento-stock.entity';
import { EstadoProducto } from './linea-recepcion.entity';
import type { RecepcionMercaderia } from './recepcion-mercaderia.entity';
import type {
  IncidenciaDto,
  LineaPorRecibirDto,
  LineaRecepcionDto,
  MovimientoDeRecepcionDto,
  OrdenDeRecepcionDto,
  OrdenPorRecibirDto,
  RecepcionDetalleDto,
  RecepcionFilaDto,
} from './recepciones.dto';
import { resolucionesPermitidas, tieneIncidencia } from './recepciones.items';
import { incidenciasPendientes, type DetalleRecepcion, type LineaConItem } from './recepciones.service';

/** Requiere `producto` cargado. */
function variante(v: ProductoVariante) {
  return {
    varianteId: v.id,
    codigoSku: v.codigoSku,
    productoId: v.producto.id,
    producto: v.producto.nombre,
    color: v.color ?? null,
    material: v.material ?? null,
    tamanio: v.tamanio ?? null,
  };
}

function orden(o: OrdenCompra): OrdenDeRecepcionDto {
  return {
    id: o.id,
    numeroOrden: o.numeroOrden,
    estado: o.estado,
    cerrable: o.estado === EstadoOrdenCompra.PARCIALMENTE_RECIBIDA,
  };
}

/** Lo que dice el remito y no llegó, si la línea es la principal de su ítem. */
function faltanteDe({ propia, item }: LineaConItem): number {
  return propia === item.principal ? item.faltante : 0;
}

/** Requiere `variante.producto`, `lineaOrden.orden` y `usuarioResolucion` cargados. */
function linea(conItem: LineaConItem): LineaRecepcionDto {
  const { linea: l, propia, item } = conItem;
  return {
    id: l.id,
    ...variante(l.variante),
    lineaOrdenId: l.lineaOrden?.id ?? null,
    ordenId: l.lineaOrden?.orden.id ?? null,
    numeroOrden: l.lineaOrden?.orden.numeroOrden ?? null,
    cantidadSolicitada: l.cantidadSolicitada,
    cantidadRemito: l.cantidadRemito,
    cantidadRecibida: l.cantidadRecibida,
    diferencia: l.cantidadRecibida - l.cantidadSolicitada,
    estadoProducto: l.estadoProducto,
    observacion: l.observacionesLinea ?? null,
    faltante: faltanteDe(conItem),
    incidencia: tieneIncidencia(propia, item),
    resolucionesPermitidas: resolucionesPermitidas(propia, item),
    resolucion: l.resolucion ?? null,
    fechaEntregaComprometida: l.fechaEntregaComprometida ?? null,
    fechaResolucion: l.fechaResolucion?.toISOString() ?? null,
    observacionResolucion: l.observacionResolucion ?? null,
    usuarioResolucion: l.usuarioResolucion?.nombreUsuario ?? null,
  };
}

/** Requiere `variante.producto`, `usuario` y `lineaRecepcion` cargados. */
function movimiento(m: MovimientoStock): MovimientoDeRecepcionDto {
  return {
    id: m.id,
    tipo: m.tipo,
    fecha: m.fechaMovimiento.toISOString(),
    lineaRecepcionId: m.lineaRecepcion!.id,
    varianteId: m.variante!.id,
    codigoSku: m.variante!.codigoSku,
    producto: m.variante!.producto.nombre,
    cantidad: m.cantidad,
    usuario: m.usuario?.nombreUsuario ?? null,
  };
}

/** Requiere `proveedor`, `ordenes`, `lineas` y `usuarioRecepcion` cargados; el detalle, lo de `obtener`. */
export const RecepcionMapper = {
  fila: (r: RecepcionMercaderia): RecepcionFilaDto => ({
    id: r.id,
    numeroRemito: r.numeroRemitoProveedor,
    fechaRecepcion: r.fechaRecepcion,
    proveedorId: r.proveedor.id,
    proveedor: r.proveedor.razonSocial,
    ordenes: r.ordenes.getItems().map((o) => o.numeroOrden),
    unidadesRecibidas: r.lineas.getItems().reduce((total, l) => total + l.cantidadRecibida, 0),
    incidenciasPendientes: incidenciasPendientes(r),
    receptor: r.usuarioRecepcion.nombreUsuario,
  }),

  detalle: ({ recepcion: r, lineas, movimientos }: DetalleRecepcion): RecepcionDetalleDto => {
    const { ordenes: _numeros, ...fila } = RecepcionMapper.fila(r);
    return {
      ...fila,
      cuitProveedor: r.proveedor.cuit,
      observaciones: r.observacionesGenerales ?? null,
      fechaRegistro: r.fechaCreacion.toISOString(),
      aprobador: r.usuarioAprobacion?.nombreUsuario ?? null,
      fechaAprobacion: r.fechaAprobacion?.toISOString() ?? null,
      motivoAprobacion: r.motivoAprobacion ?? null,
      tieneRemito: Boolean(r.remitoPdf),
      ordenes: r.ordenes.getItems().map(orden),
      lineas: lineas.map(linea),
      movimientos: movimientos.map(movimiento),
    };
  },
};

/** Requiere `recepcion.proveedor`, `variante.producto` y `lineaOrden.orden` cargados. */
export const IncidenciaMapper = {
  fila: (conItem: LineaConItem): IncidenciaDto => {
    const { linea: l, propia, item } = conItem;
    return {
      lineaId: l.id,
      recepcionId: l.recepcion.id,
      numeroRemito: l.recepcion.numeroRemitoProveedor,
      fechaRecepcion: l.recepcion.fechaRecepcion,
      proveedorId: l.recepcion.proveedor.id,
      proveedor: l.recepcion.proveedor.razonSocial,
      orden: l.lineaOrden ? orden(l.lineaOrden.orden) : null,
      ...variante(l.variante),
      estadoProducto: l.estadoProducto,
      cantidadRemito: item.remito,
      cantidadRecibida: l.cantidadRecibida,
      noConformes: l.estadoProducto === EstadoProducto.CONFORME ? 0 : l.cantidadRecibida,
      faltante: faltanteDe(conItem),
      observacion: l.observacionesLinea ?? null,
      resolucionesPermitidas: resolucionesPermitidas(propia, item),
    };
  },
};

/** Requiere `lineas.variante.producto` cargado. */
export const OrdenPorRecibirMapper = {
  fila: ({ orden: o, capacidades }: OrdenParaRecibir): OrdenPorRecibirDto => ({
    id: o.id,
    numeroOrden: o.numeroOrden,
    fechaEmision: o.fechaEmision,
    fechaEntregaEstimada: o.fechaEntregaEstimada,
    estado: o.estado,
    lineas: [...capacidades]
      .filter(([, capacidad]) => capacidad.porConsumir > 0)
      .map(([l, capacidad]) => lineaPorRecibir(l, capacidad)),
  }),
};

function lineaPorRecibir(l: LineaOrdenCompra, c: CapacidadLinea): LineaPorRecibirDto {
  return {
    lineaOrdenId: l.id,
    ...variante(l.variante),
    cantidadSolicitada: l.cantidadSolicitada,
    cantidadRecibida: c.recibida,
    cantidadConsumida: c.consumida,
    pendiente: c.pendienteDeConsumir,
    maximo: c.porConsumir,
    toleranciaPorcentaje: c.toleranciaPorcentaje,
  };
}
