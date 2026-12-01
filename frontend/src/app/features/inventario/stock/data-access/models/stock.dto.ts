import { components } from '@core/http/generated/api';

/** Stock de una variante en el listado (contrato: `StockFila`). */
export type StockFilaDto = components['schemas']['StockFila'];

/** Stock de una variante con sus últimos movimientos (contrato: `StockDetalle`). */
export type StockDetalleDto = components['schemas']['StockDetalle'];

/** Cifras de la bajada del listado (contrato: `StockResumen`). */
export type StockResumenDto = components['schemas']['StockResumen'];

/** Movimiento de stock (contrato: `MovimientoStockFila`). */
export type MovimientoStockFilaDto = components['schemas']['MovimientoStockFila'];

/** Ajuste manual, por diferencia o por cantidad contada (contrato: `AjusteStock`). */
export type AjusteStockDto = components['schemas']['AjusteStock'];

export type TipoMovimientoStock = MovimientoStockFilaDto['tipo'];
export type NivelStock = NonNullable<StockFilaDto['nivel']>;

/** Categoría para el filtro del listado (contrato: `CategoriaFila`). */
export type CategoriaOpcionDto = components['schemas']['CategoriaFila'];
