import { components } from '@core/http/generated/api';

/** Datos del formulario de alta de un proveedor (contrato: `ProveedorAlta`). */
export type ProveedorAltaDto = components['schemas']['ProveedorAlta'];

/** Datos del formulario de edición, con los mismos campos que el alta (contrato: `ProveedorEdicion`). */
export type ProveedorEdicionDto = components['schemas']['ProveedorEdicion'];
