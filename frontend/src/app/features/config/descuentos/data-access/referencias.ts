import { Observable, map } from 'rxjs';
import { Paginado } from '@shared/data-access/api.types';
import { formatearArs } from '@core/formatters/ars.pipe';
import { FuenteReferencia } from '@shared/ui';
import { DescuentosApi } from './descuentos.api';
import { CategoriaOpcionDto, ProductoOpcionDto, VarianteOpcionDto } from './models/descuento.dto';

/** Categoría, producto o variante elegidos, tal como los informa el detalle del descuento o una fila de la búsqueda. */
export interface AlcanceReferencia {
  id: number;
  nombre: string;
  codigo?: string | null;
}

/** Texto de una categoría con su padre: «Cristalería › Copas». */
export function nombreCategoria(c: Pick<CategoriaOpcionDto, 'nombre' | 'padre'>): string {
  return c.padre ? `${c.padre} › ${c.nombre}` : c.nombre;
}

/** «Copa de vino · Ámbar · 350 ml». */
export function nombreVariante(
  v: Pick<VarianteOpcionDto, 'producto' | 'color' | 'material' | 'tamanio'>,
): string {
  return [v.producto, v.color, v.material, v.tamanio].filter(Boolean).join(' · ');
}

/** Categorías activas de todos los niveles. */
export function fuenteCategorias(api: DescuentosApi): FuenteReferencia<AlcanceReferencia> {
  return {
    nombre: { singular: 'categoría', plural: 'categorías', femenino: true },
    clave: (c) => c.id,
    etiqueta: (c) => c.nombre,
    columnas: [{ clave: 'nombre', encabezado: 'Nombre', principal: true, valor: (c) => c.nombre }],
    buscar: (consulta) =>
      mapear(api.buscarCategorias(consulta), (c) => ({ id: c.id, nombre: nombreCategoria(c) })),
    descripcion: 'Categorías activas. El descuento alcanza también a sus subcategorías.',
    ficha: 'categoria',
  };
}

/** Productos activos de tipo bien. */
export function fuenteProductos(api: DescuentosApi): FuenteReferencia<AlcanceReferencia> {
  return {
    nombre: { singular: 'producto', plural: 'productos' },
    clave: (p) => p.id,
    etiqueta: (p) => p.nombre,
    codigo: (p) => p.codigo ?? null,
    columnas: [
      { clave: 'nombre', encabezado: 'Producto', principal: true, valor: (p) => p.nombre },
      { clave: 'codigo', encabezado: 'Código interno', valor: (p) => p.codigo ?? null },
    ],
    buscar: (consulta) =>
      mapear(api.buscarProductos(consulta), (p: ProductoOpcionDto) => ({
        id: p.id,
        nombre: p.nombre,
        codigo: p.codigoInterno,
      })),
    paginada: true,
    descripcion: 'Productos activos. El descuento alcanza a todas sus variantes.',
    ficha: 'producto',
  };
}

/** Variantes activas, con su precio vigente. */
export function fuenteVariantes(api: DescuentosApi): FuenteReferencia<AlcanceReferencia> {
  return {
    nombre: { singular: 'variante', plural: 'variantes', femenino: true },
    clave: (v) => v.id,
    etiqueta: (v) => v.nombre,
    codigo: (v) => v.codigo ?? null,
    columnas: [
      { clave: 'nombre', encabezado: 'Variante', principal: true, valor: (v) => v.nombre },
      { clave: 'codigo', encabezado: 'SKU y precio', valor: (v) => v.codigo ?? null },
    ],
    buscar: (consulta) =>
      mapear(api.buscarVariantes(consulta), (v: VarianteOpcionDto) => ({
        id: v.varianteId,
        nombre: nombreVariante(v),
        codigo: `${v.codigoSku} · ${v.precioVigente === null ? 'Sin precio' : formatearArs(v.precioVigente)}`,
      })),
    paginada: true,
    amplia: true,
    descripcion: 'Variantes activas, con su precio vigente.',
  };
}

function mapear<T>(
  busqueda: Observable<Paginado<T>>,
  aReferencia: (registro: T) => AlcanceReferencia,
): Observable<Paginado<AlcanceReferencia>> {
  return busqueda.pipe(map((pagina) => ({ ...pagina, datos: pagina.datos.map(aReferencia) })));
}
