import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  CUIT_DUPLICADO: {
    status: 409,
    code: 'PROVEEDOR_CUIT_DUPLICADO',
    mensaje: 'Ya existe un proveedor, activo o inactivo, con ese CUIT.',
  },
  CONDICION_PAGO_NO_DISPONIBLE: {
    status: 409,
    code: 'PROVEEDOR_CONDICION_PAGO_NO_DISPONIBLE',
    mensaje: 'La condición de pago no existe o está inactiva.',
  },
} as const satisfies Record<string, DefinicionError>;
