import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  CUIT_DUPLICADO: {
    status: 409,
    code: 'PROVEEDOR_CUIT_DUPLICADO',
    mensaje: 'Ya existe un proveedor, activo o inactivo, con ese CUIT.',
  },
} as const satisfies Record<string, DefinicionError>;
