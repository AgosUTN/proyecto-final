import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  NO_DISPONIBLE: {
    status: 503,
    code: 'CORREO_NO_DISPONIBLE',
    mensaje: 'El correo electrónico no pudo enviarse. Es posible volver a intentarlo en unos minutos.',
  },
} as const satisfies Record<string, DefinicionError>;
