import { components } from '@core/http/generated/api';

/** Condición de pago que puede elegirse como habitual del proveedor (contrato: `CondicionPagoFila`). */
export type CondicionPagoOpcionDto = components['schemas']['CondicionPagoFila'];

/** Condición de pago del selector: la que informa el detalle del proveedor (id y nombre) o una fila de la búsqueda. */
export type CondicionPagoReferencia = Pick<CondicionPagoOpcionDto, 'id' | 'nombre'> &
  Partial<CondicionPagoOpcionDto>;
