import type { DefinicionError } from '../../shared/http/api-error';

/**
 * La configuración solo se edita y su valor se valida en el esquema: no tiene errores de negocio propios. Si el registro
 * no existe, el manejador central responde 404 `NO_ENCONTRADO`.
 */
export const ERRORES = {} as const satisfies Record<string, DefinicionError>;
