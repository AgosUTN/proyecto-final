import type { DefinicionError } from '../../shared/http/api-error';

/**
 * Las tolerancias solo se editan y sus valores se validan en el esquema: no tienen errores de negocio propios. Si el
 * registro no existe, el manejador central responde 404 `NO_ENCONTRADO`.
 */
export const ERRORES = {} as const satisfies Record<string, DefinicionError>;
