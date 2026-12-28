import { components } from '@core/http/generated/api';

/** Datos fiscales del negocio (contrato: `DatosFiscalesDetalle`). */
export type DatosFiscalesDetalleDto = components['schemas']['DatosFiscalesDetalle'];
/** Edición de los datos fiscales (contrato: `DatosFiscalesEdicion`). */
export type DatosFiscalesEdicionDto = components['schemas']['DatosFiscalesEdicion'];
/** Condición frente al IVA que puede tener el negocio. */
export type CondicionIvaNegocio = DatosFiscalesDetalleDto['condicionIva'];
