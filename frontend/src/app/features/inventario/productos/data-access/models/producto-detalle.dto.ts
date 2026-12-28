import { components } from '@core/http/generated/api';

/** Detalle de un producto con sus variantes, proveedores, precio y costo vigentes (contrato: `ProductoDetalle`). */
export type ProductoDetalleDto = components['schemas']['ProductoDetalle'];

/** Variante de un producto, con su SKU y su stock (contrato: `ProductoVariante`). */
export type VarianteDto = components['schemas']['ProductoVariante'];

/** Foto de una variante (contrato: `ProductoFoto`). */
export type FotoDto = components['schemas']['ProductoFoto'];

/** Historial de precios y costos (contrato: `ProductoHistorial`). */
export type HistorialDto = components['schemas']['ProductoHistorial'];

/** Publicación del producto en la tienda online (contrato: `PublicacionTiendanube`). */
export type PublicacionTiendaDto = components['schemas']['PublicacionTiendanube'];
/** Estado de la publicación de un producto del listado (contrato: `PublicacionTiendanubeResumen`). */
export type PublicacionResumenDto = components['schemas']['PublicacionTiendanubeResumen'];
/** Resultado de agregar productos a la integración con Tiendanube (contrato: `ResultadoAgregarTiendanube`). */
export type ResultadoAgregarDto = components['schemas']['ResultadoAgregarTiendanube'];
