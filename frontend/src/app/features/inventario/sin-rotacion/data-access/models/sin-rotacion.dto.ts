import { components } from '@core/http/generated/api';

/** Variante sin rotación (contrato: `SinRotacionFila`). */
export type SinRotacionFilaDto = components['schemas']['SinRotacionFila'];

/** Página de variantes sin rotación con el valor inmovilizado total (contrato: `SinRotacionPagina`). */
export type SinRotacionPaginaDto = components['schemas']['SinRotacionPagina'];

/** Categoría del filtro (contrato: `CategoriaFila`). */
export type CategoriaOpcionDto = components['schemas']['CategoriaFila'];

/** Promoción de liquidación de las variantes elegidas (contrato: `LiquidacionAlta`). */
export type LiquidacionAltaDto = components['schemas']['LiquidacionAlta'];

/** Descuento que crea la liquidación, uno por variante (contrato: `DescuentoFila`). */
export type DescuentoCreadoDto = components['schemas']['DescuentoFila'];
