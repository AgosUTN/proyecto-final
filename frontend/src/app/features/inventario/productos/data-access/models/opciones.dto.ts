import { components } from '@core/http/generated/api';

/** Categoría que puede asignarse a un producto (contrato: `CategoriaFila`). */
export type CategoriaOpcionDto = components['schemas']['CategoriaFila'];

/** Proveedor que puede asignarse a un producto (contrato: `ProveedorFila`). */
export type ProveedorOpcionDto = components['schemas']['ProveedorFila'];

/** Tolerancias de compra generales, que rigen para los productos sin tolerancias propias (contrato: `ToleranciaCompraDetalle`). */
export type ToleranciasGeneralesDto = components['schemas']['ToleranciaCompraDetalle'];
