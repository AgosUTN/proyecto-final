import { components } from '@core/http/generated/api';

/** Fila del listado de medios de pago (contrato: `MedioPagoFila`). */
export type MedioPagoFilaDto = components['schemas']['MedioPagoFila'];
/** Detalle de un medio de pago (contrato: `MedioPagoDetalle`). */
export type MedioPagoDetalleDto = components['schemas']['MedioPagoDetalle'];
/** Edición de un medio de pago (contrato: `MedioPagoEdicion`). El nombre es fijo. */
export type MedioPagoEdicionDto = components['schemas']['MedioPagoEdicion'];
