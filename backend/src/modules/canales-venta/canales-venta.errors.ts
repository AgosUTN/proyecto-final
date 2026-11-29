import type { DefinicionError } from '../../shared/http/api-error';

/** El catálogo solo se edita y sus datos se validan en el esquema: no tiene errores de negocio propios. */
export const ERRORES = {} as const satisfies Record<string, DefinicionError>;
