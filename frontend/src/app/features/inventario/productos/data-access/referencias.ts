import { formatearCuit } from '@core/formatters/cuit.pipe';
import { FuenteReferencia } from '@shared/ui';
import { CategoriaOpcionDto, ProveedorOpcionDto } from './models/opciones.dto';
import { ProductosApi } from './productos.api';

/**
 * Proveedor de un producto: lo que informa el detalle del producto (id y razón social) o una fila completa de la
 * búsqueda.
 */
export type ProveedorReferencia = Pick<ProveedorOpcionDto, 'id' | 'razonSocial'> &
  Partial<ProveedorOpcionDto>;

/** Texto de una categoría con su padre: «Cristalería › Copas». */
export function nombreCategoria(c: Pick<CategoriaOpcionDto, 'nombre' | 'padre'>): string {
  return c.padre ? `${c.padre} › ${c.nombre}` : c.nombre;
}

/** Categorías activas sin subcategorías, las únicas que admiten productos (selector de referencia). */
export function fuenteCategoriasHoja(api: ProductosApi): FuenteReferencia<CategoriaOpcionDto> {
  return {
    nombre: { singular: 'categoría', plural: 'categorías', femenino: true },
    clave: (c) => c.id,
    etiqueta: nombreCategoria,
    columnas: [
      { clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (c) => c.nombre },
      { clave: 'padre', encabezado: 'Categoría padre', valor: (c) => c.padre ?? 'Primer nivel' },
    ],
    buscar: (consulta) => api.buscarCategoriasHoja(consulta),
    descripcion: 'Categorías activas sin subcategorías.',
    ficha: 'categoria',
  };
}

/** Proveedores activos que pueden asignarse a un producto (selector de referencia múltiple). */
export function fuenteProveedores(api: ProductosApi): FuenteReferencia<ProveedorReferencia> {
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
