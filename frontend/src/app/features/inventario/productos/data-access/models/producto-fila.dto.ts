import { components } from '@core/http/generated/api';

/** Fila del listado de productos (contrato: `ProductoFila`). */
export type ProductoFilaDto = components['schemas']['ProductoFila'];

/** BIEN o SERVICIO. Un servicio no tiene stock ni precio de venta y solo se usa en compras. */
export type TipoProducto = ProductoFilaDto['tipo'];
