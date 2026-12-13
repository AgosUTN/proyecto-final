import { centavosAMonto } from '../../shared/dinero';
import { referenciaDeComprobante } from '../comprobantes-proveedor/comprobante-referencia';
import { referenciaDeRecepcion } from '../recepciones/recepcion-referencia';
import type { LineaOrdenCompra } from './linea-orden-compra.entity';
import type { OrdenCompra } from './orden-compra.entity';
import type { CantidadesLinea } from './ordenes-compra.cantidades';
import type {
  LineaOrdenCompraDto,
  OrdenCompraDetalleDto,
  OrdenCompraFilaDto,
  ProveedorConSugerenciasDto,
  SugerenciaReposicionDto,
  VarianteElegibleDto,
} from './ordenes-compra.dto';
import type { DetalleOrden, VarianteElegible } from './ordenes-compra.service';
import type { ProveedorConSugerencias, SugerenciaReposicion } from './ordenes-compra.sugerencias';

/** Requiere `variante.producto` cargado. */
function linea(l: LineaOrdenCompra, cantidades: CantidadesLinea): LineaOrdenCompraDto {
  const v = l.variante;
  return {
    id: l.id,
    varianteId: v.id,
    codigoSku: v.codigoSku,
    productoId: v.producto.id,
    producto: v.producto.nombre,
    tipo: v.producto.tipo,
    color: v.color ?? null,
    material: v.material ?? null,
    tamanio: v.tamanio ?? null,
    cantidadSolicitada: l.cantidadSolicitada,
    precioUnitario: centavosAMonto(l.precioUnitario),
    subtotal: centavosAMonto(l.subtotal),
    cantidadRecibida: cantidades.recibida,
    cantidadConsumida: cantidades.consumida,
    cantidadFacturada: cantidades.facturada,
    cantidadPendiente: cantidades.pendiente,
  };
}

/** Requiere `proveedor` y `lineas.variante.producto` cargados; el detalle, también `condicionPago` y `usuarioEmision`. */
export const OrdenCompraMapper = {
  fila: (o: OrdenCompra): OrdenCompraFilaDto => ({
    id: o.id,
    numeroOrden: o.numeroOrden,
    fechaEmision: o.fechaEmision,
    fechaEntregaEstimada: o.fechaEntregaEstimada,
    estado: o.estado,
    // Todas las líneas son del mismo tipo: rige el de la primera
    tipo: o.lineas.getItems()[0]!.variante.producto.tipo,
    proveedorId: o.proveedor.id,
    proveedor: o.proveedor.razonSocial,
    montoTotal: centavosAMonto(o.montoTotal),
  }),

  detalle: ({ orden: o, cantidades, recepciones, comprobantes }: DetalleOrden): OrdenCompraDetalleDto => ({
    ...OrdenCompraMapper.fila(o),
    cuitProveedor: o.proveedor.cuit,
    condicionPagoId: o.condicionPago.id,
    condicionPago: o.condicionPago.nombre,
    cantidadCuotas: o.cantidadCuotas,
    diasPrimeraCuota: o.diasPrimeraCuota,
    diasEntreCuotas: o.diasEntreCuotas,
    tasaInteresMoraAnual: o.tasaInteresMoraAnual,
    observaciones: o.observaciones ?? null,
    // Las órdenes anteriores a la columna no tienen usuario de emisión
    usuarioEmision: o.usuarioEmision?.nombreUsuario ?? null,
    motivoCierre: o.motivoCierre ?? null,
    fechaCierre: o.fechaCierre?.toISOString() ?? null,
    lineas: o.lineas.getItems().map((l) => linea(l, cantidades.get(l)!)),
    recepciones: recepciones.map(referenciaDeRecepcion),
    comprobantes: comprobantes.map(referenciaDeComprobante),
  }),
};

/** Requiere `producto` cargado en la variante. */
export const VarianteElegibleMapper = {
  fila: ({ variante: v, costoVigente, stock }: VarianteElegible): VarianteElegibleDto => ({
    varianteId: v.id,
    codigoSku: v.codigoSku,
    productoId: v.producto.id,
    producto: v.producto.nombre,
    tipo: v.producto.tipo,
    color: v.color ?? null,
    material: v.material ?? null,
    tamanio: v.tamanio ?? null,
    costoVigente: costoVigente === null ? null : centavosAMonto(costoVigente),
    disponible: stock?.disponible ?? null,
    pendiente: stock?.pendiente ?? null,
    stockMinimo: stock?.stockMinimo ?? null,
  }),
};

/** Requiere `producto` cargado en la variante. */
export const SugerenciaMapper = {
  fila: (s: SugerenciaReposicion): SugerenciaReposicionDto => ({
    varianteId: s.variante.id,
    codigoSku: s.variante.codigoSku,
    productoId: s.variante.producto.id,
    producto: s.variante.producto.nombre,
    color: s.variante.color ?? null,
    material: s.variante.material ?? null,
    tamanio: s.variante.tamanio ?? null,
    disponible: s.disponible,
    pendiente: s.pendiente,
    stockMinimo: s.stockMinimo,
    vendidas: s.vendidas,
    cantidadSugerida: s.cantidadSugerida,
    costoVigente: s.costoVigente === null ? null : centavosAMonto(s.costoVigente),
    bajaConfianza: s.bajaConfianza,
  }),

  proveedor: ({ proveedor: p, variantes }: ProveedorConSugerencias): ProveedorConSugerenciasDto => ({
    proveedorId: p.id,
    razonSocial: p.razonSocial,
    cuit: p.cuit,
    plazoEntregaDias: p.plazoEntregaDias,
    variantes,
  }),
};
