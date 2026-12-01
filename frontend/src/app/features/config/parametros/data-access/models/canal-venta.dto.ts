import { components } from '@core/http/generated/api';

/** Fila del listado de canales de venta (contrato: `CanalVentaFila`). */
export type CanalVentaFilaDto = components['schemas']['CanalVentaFila'];
/** Detalle de un canal de venta (contrato: `CanalVentaDetalle`). */
export type CanalVentaDetalleDto = components['schemas']['CanalVentaDetalle'];
/** Edición de un canal de venta (contrato: `CanalVentaEdicion`). El nombre es fijo. */
export type CanalVentaEdicionDto = components['schemas']['CanalVentaEdicion'];
