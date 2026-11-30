import { components } from '@core/http/generated/api';

/** Fila del listado de proveedores (contrato: `ProveedorFila`). */
export type ProveedorFilaDto = components['schemas']['ProveedorFila'];

/** Condición tributaria del proveedor, tal como la define el contrato. */
export type CondicionTributaria = ProveedorFilaDto['condicionTributaria'];
