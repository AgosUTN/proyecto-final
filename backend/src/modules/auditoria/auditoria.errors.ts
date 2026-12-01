import type { DefinicionError } from '../../shared/http/api-error';

/**
 * La auditoría es de solo lectura (RNS-AUD-03) y no tiene errores de negocio propios: el rango de fechas se valida en
 * el esquema del listado.
 */
export const ERRORES = {} as const satisfies Record<string, DefinicionError>;
