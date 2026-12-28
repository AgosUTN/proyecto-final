import { components } from '@core/http/generated/api';

/** Fila del listado de condiciones de pago (contrato: `CondicionPagoFila`). */
export type CondicionPagoFilaDto = components['schemas']['CondicionPagoFila'];
/** Detalle de una condición de pago (contrato: `CondicionPagoDetalle`). */
export type CondicionPagoDetalleDto = components['schemas']['CondicionPagoDetalle'];
/** Alta de una condición de pago (contrato: `CondicionPagoAlta`). Se crea activa. */
export type CondicionPagoAltaDto = components['schemas']['CondicionPagoAlta'];
/** Edición de una condición de pago (contrato: `CondicionPagoEdicion`). Incluye `activo`: no se elimina. */
export type CondicionPagoEdicionDto = components['schemas']['CondicionPagoEdicion'];
