import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  ENVIO_RECIENTE: {
    status: 429,
    code: 'CODIGO_ENVIO_RECIENTE',
    mensaje:
      'Ya se envió un código de verificación hace menos de un minuto. Es posible solicitar otro al cumplirse ese plazo.',
  },
  /** Misma respuesta para un código incorrecto, vencido, agotado o ya utilizado. */
  CODIGO_INVALIDO: {
    status: 409,
    code: 'CODIGO_VERIFICACION_INVALIDO',
    mensaje: 'El código de verificación no es válido o está vencido.',
  },
} as const satisfies Record<string, DefinicionError>;
