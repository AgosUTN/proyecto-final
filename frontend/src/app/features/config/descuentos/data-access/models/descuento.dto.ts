import { components } from '@core/http/generated/api';

/** Fila del listado de descuentos (contrato: `DescuentoFila`). */
export type DescuentoFilaDto = components['schemas']['DescuentoFila'];
/** Detalle de un descuento (contrato: `DescuentoDetalle`), con su alcance para el selector. */
export type DescuentoDetalleDto = components['schemas']['DescuentoDetalle'];
/** Alta de un descuento (contrato: `DescuentoAlta`). */
export type DescuentoAltaDto = components['schemas']['DescuentoAlta'];
/** Edición de un descuento (contrato: `DescuentoEdicion`): el formulario completo. */
export type DescuentoEdicionDto = components['schemas']['DescuentoEdicion'];

export type TipoDescuento = DescuentoFilaDto['tipoDescuento'];
export type AplicableA = DescuentoFilaDto['aplicableA'];
export type EstadoDescuento = DescuentoFilaDto['estado'];

/** Categoría que se ofrece como alcance (contrato: `CategoriaFila`). */
export type CategoriaOpcionDto = components['schemas']['CategoriaFila'];
/** Producto que se ofrece como alcance (contrato: `ProductoFila`). */
export type ProductoOpcionDto = components['schemas']['ProductoFila'];
/** Variante que se ofrece como alcance (contrato: `StockFila`). */
export type VarianteOpcionDto = components['schemas']['StockFila'];
