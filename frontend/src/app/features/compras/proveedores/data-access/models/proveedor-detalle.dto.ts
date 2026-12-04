import { components } from '@core/http/generated/api';

/** Detalle de un proveedor, para el formulario de edición (contrato: `ProveedorDetalle`). */
export type ProveedorDetalleDto = components['schemas']['ProveedorDetalle'];

/** Método de pago que acepta el proveedor (contrato: valores de `ProveedorDetalle.metodosPago`). */
export type MetodoPagoProveedor = ProveedorDetalleDto['metodosPago'][number];
