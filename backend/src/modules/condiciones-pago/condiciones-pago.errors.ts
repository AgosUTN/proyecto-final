import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  NOMBRE_DUPLICADO: {
    status: 409,
    code: 'CONDICION_PAGO_NOMBRE_DUPLICADO',
    mensaje: 'Ya existe una condición de pago con ese nombre.',
  },
} as const satisfies Record<string, DefinicionError>;
