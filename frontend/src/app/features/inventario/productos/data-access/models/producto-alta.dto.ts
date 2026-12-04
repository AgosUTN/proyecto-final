import { components } from '@core/http/generated/api';

/** Alta de un producto con sus variantes, su precio y su costo iniciales (contrato: `ProductoAlta`). */
export type ProductoAltaDto = components['schemas']['ProductoAlta'];

/** Formulario completo de edición, sin código interno, precio ni costo (contrato: `ProductoEdicion`). */
export type ProductoEdicionDto = components['schemas']['ProductoEdicion'];

/** Nuevo precio o costo con su fecha de vigencia (contrato: `RegistroVigencia`). */
export type RegistroVigenciaDto = components['schemas']['RegistroVigencia'];

/** Resultado de una acción masiva del listado (contrato: `ProductoAccionMasiva`). */
export type AccionMasivaDto = components['schemas']['ProductoAccionMasiva'];
