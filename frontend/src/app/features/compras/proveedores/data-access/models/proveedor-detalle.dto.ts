import { components } from '@core/http/generated/api';

/** Detalle de un proveedor, para el formulario de edición (contrato: `ProveedorDetalle`). */
export type ProveedorDetalleDto = components['schemas']['ProveedorDetalle'];

/** Método con el que se le paga al proveedor, tal como lo define el contrato. */
export type MetodoPagoProveedor = ProveedorDetalleDto['metodosPago'][number];
