import { formatearCuit } from '@core/formatters/cuit.pipe';
import { FechaPipe } from '@core/formatters/fecha.pipe';
import { cantidad, nombreVariante } from '@core/formatters/texto';
import { FuenteReferencia } from '@shared/ui';
import { OrdenReferencia, ProveedorReferencia, VarianteProveedorDto } from './models/recepcion.dto';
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

/** Variantes del proveedor para agregar a la recepción (RNS-REC-04). Las que ya tienen su línea no se pueden elegir. */
export function fuenteVariantes(
  api: RecepcionesApi,
  proveedorId: () => number,
  enLaRecepcion: (varianteId: number) => boolean,
): FuenteReferencia<VarianteProveedorDto> {
  return {
    nombre: { singular: 'variante', plural: 'variantes', femenino: true },
    clave: (v) => v.varianteId,
    etiqueta: nombreVariante,
    codigo: (v) => v.codigoSku,
    columnas: [
      { clave: 'codigoSku', encabezado: 'SKU', valor: (v) => v.codigoSku },
      { clave: 'producto', encabezado: 'Variante', principal: true, valor: nombreVariante },
    ],
    buscar: (consulta) => api.buscarVariantes(consulta, proveedorId()),
    paginada: true,
    descripcion:
      'Variantes activas de los productos del proveedor. Las que ya figuran en la recepción no se pueden elegir.',
    noElegible: (v) => (enLaRecepcion(v.varianteId) ? 'En la recepción' : null),
  };
}
