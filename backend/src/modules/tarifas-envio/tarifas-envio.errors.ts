import type { DefinicionError } from '../../shared/http/api-error';

/** Las tarifas solo se editan y sus datos se validan en el esquema: no tienen errores de negocio propios. */
export const ERRORES = {} as const satisfies Record<string, DefinicionError>;
