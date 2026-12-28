import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  PROCESADOR_NO_DISPONIBLE: {
    status: 503,
    code: 'PAGO_PROCESADOR_NO_DISPONIBLE',
    mensaje: 'El procesador de pagos no está disponible y la operación no se completó. Es posible reintentarla en unos minutos.',
  },
} as const satisfies Record<string, DefinicionError>;
