import { formatearCuit } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad, nombreVariante } from '@core/formatters/texto';
import { FuenteReferencia, buscarEnLista, fuenteDeConsulta } from '@shared/ui';
import {
  ComprobanteReferenciaDto,
  FacturaPorRecibirDto,
  OrdenReferencia,
  ProveedorReferencia,
  VarianteDeLinea,
} from './models/recepcion.dto';
import { RecepcionesApi } from './recepciones.api';

const fecha = new FechaPipe();

/** Proveedores activos, los únicos con los que se registra una recepción. */
export function fuenteProveedores(api: RecepcionesApi): FuenteReferencia<ProveedorReferencia> {
  const cuit = (p: ProveedorReferencia) => (p.cuit ? formatearCuit(p.cuit) : null);
  return {
    nombre: { singular: 'proveedor', plural: 'proveedores' },
    clave: (p) => p.id,
    etiqueta: (p) => p.razonSocial,
    codigo: cuit,
    columnas: [
      {
        clave: 'razonSocial',
        encabezado: 'Razón social',
        principal: true,
        valor: (p) => p.razonSocial,
      },
      { clave: 'cuit', encabezado: 'CUIT', valor: cuit },
    ],
    buscar: (consulta) => api.buscarProveedores(consulta),
    paginada: true,
    ficha: 'proveedor',
  };
}

/** Líneas con cantidad pendiente de una orden, las que precarga la recepción. */
export function lineasPendientes(orden: Pick<OrdenReferencia, 'lineas'>): number {
  return orden.lineas?.filter((l) => l.pendiente > 0).length ?? 0;
}

/** Órdenes de bienes del proveedor que todavía pueden recibir un remito. */
export function fuenteOrdenes(
  api: RecepcionesApi,
  proveedorId: () => number,
): FuenteReferencia<OrdenReferencia> {
  return {
    nombre: { singular: 'orden de compra', plural: 'órdenes de compra', femenino: true },
    clave: (o) => o.id,
    etiqueta: (o) => o.numeroOrden,
    codigo: (o) => (o.fechaEmision ? `Emitida el ${fecha.transform(o.fechaEmision)}` : null),
    columnas: [
      { clave: 'numero', encabezado: 'Número', principal: true, valor: (o) => o.numeroOrden },
      { clave: 'emision', encabezado: 'Emisión', valor: (o) => fecha.transform(o.fechaEmision) },
      {
        clave: 'entrega',
        encabezado: 'Entrega estimada',
        secundaria: true,
        valor: (o) => fecha.transform(o.fechaEntregaEstimada),
      },
      {
        clave: 'lineas',
        encabezado: 'Pendiente',
        alinear: 'fin',
        valor: (o) => cantidad(lineasPendientes(o), 'línea', 'líneas'),
      },
    ],
    buscar: (consulta) => api.buscarOrdenes(consulta, proveedorId()),
    paginada: true,
    descripcion: 'Órdenes de compra del proveedor que admiten un remito.',
    ficha: 'orden-compra',
  };
}

/** Facturas de bienes del proveedor que llegaron antes que su remito. */
export function fuenteFacturas(
  api: RecepcionesApi,
  proveedorId: () => number,
): FuenteReferencia<FacturaPorRecibirDto> {
  return {
    nombre: { singular: 'factura', plural: 'facturas', femenino: true },
    clave: (f) => f.id,
    etiqueta: (f) => f.denominacion,
    codigo: (f) => f.numeroOrden,
    columnas: [
      { clave: 'numero', encabezado: 'Factura', principal: true, valor: (f) => f.denominacion },
      { clave: 'emision', encabezado: 'Emisión', valor: (f) => fecha.transform(f.fechaEmision) },
      { clave: 'orden', encabezado: 'Orden de compra', valor: (f) => f.numeroOrden },
      {
        clave: 'lineas',
        encabezado: 'Pendiente',
        alinear: 'fin',
        valor: (f) => cantidad(f.lineas.filter((l) => l.pendiente > 0).length, 'línea', 'líneas'),
      },
    ],
    buscar: (consulta) => api.buscarFacturas(consulta, proveedorId()),
    paginada: true,
    descripcion: 'Facturas del proveedor que esperan su mercadería.',
    ficha: 'comprobante-proveedor',
  };
}

/** Facturas de una recepción guardada, cada una con su ficha. */
export const fuenteFacturasAsociadas = fuenteDeConsulta<ComprobanteReferenciaDto>({
  nombre: { singular: 'factura', plural: 'facturas', femenino: true },
  etiqueta: (f) => f.denominacion,
  ficha: 'comprobante-proveedor',
});

/**
 * Variantes para agregar una línea: las del proveedor (RNS-REC-04) o, contra facturas, solo las que ellas incluyen, que
 * informa `deFacturas`. Las que ya tienen su línea no se pueden elegir.
 */
export function fuenteVariantes(
  api: RecepcionesApi,
  proveedorId: () => number,
  enLaRecepcion: (varianteId: number) => boolean,
  deFacturas: () => readonly VarianteDeLinea[] | null,
): FuenteReferencia<VarianteDeLinea> {
  return {
    nombre: { singular: 'variante', plural: 'variantes', femenino: true },
    clave: (v) => v.varianteId,
    etiqueta: nombreVariante,
    codigo: (v) => v.codigoSku,
    columnas: [
      { clave: 'codigoSku', encabezado: 'SKU', valor: (v) => v.codigoSku },
      { clave: 'producto', encabezado: 'Variante', principal: true, valor: nombreVariante },
    ],
    buscar: (consulta) => {
      const variantes = deFacturas();
      return variantes
        ? buscarEnLista(variantes, consulta, (v) => `${v.codigoSku} ${nombreVariante(v)}`)
        : api.buscarVariantes(consulta, proveedorId());
    },
    paginada: true,
    get descripcion() {
      return deFacturas()
        ? 'Variantes de las facturas seleccionadas. Las que ya figuran en la recepción no se pueden elegir.'
        : 'Variantes activas de los productos del proveedor. Las que ya figuran en la recepción no se pueden elegir.';
    },
    noElegible: (v) => (enLaRecepcion(v.varianteId) ? 'En la recepción' : null),
  };
}
