import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  /** Misma respuesta para usuario inexistente, inactivo, sin contraseña o con contraseña incorrecta. */
  CREDENCIALES_INVALIDAS: {
    status: 401,
    code: 'CREDENCIALES_INVALIDAS',
    mensaje: 'El nombre de usuario o la contraseña no son válidos.',
  },
  /** El segundo paso del inicio de sesión se pidió sin el primero o después de su vencimiento. */
  VERIFICACION_VENCIDA: {
    status: 401,
    code: 'VERIFICACION_VENCIDA',
    mensaje: 'El tiempo para completar la verificación en dos pasos venció. Debe iniciarse sesión nuevamente.',
  },
  CONTRASENA_ACTUAL_INVALIDA: {
    status: 409,
    code: 'CONTRASENA_ACTUAL_INVALIDA',
    mensaje: 'La contraseña actual no es válida.',
  },
  CONTRASENA_SIN_CAMBIOS: {
    status: 409,
    code: 'CONTRASENA_SIN_CAMBIOS',
    mensaje: 'La contraseña nueva debe ser distinta de la actual.',
  },
  AUTENTICADOR_YA_ACTIVO: {
    status: 409,
    code: 'AUTENTICADOR_YA_ACTIVO',
    mensaje: 'La verificación en dos pasos ya está activa.',
  },
  AUTENTICADOR_NO_ACTIVO: {
    status: 409,
    code: 'AUTENTICADOR_NO_ACTIVO',
    mensaje: 'La verificación en dos pasos no está activa.',
  },
  AUTENTICADOR_SIN_INICIAR: {
    status: 409,
    code: 'AUTENTICADOR_SIN_INICIAR',
    mensaje: 'La activación de la verificación en dos pasos no se inició o fue reemplazada por otra.',
  },
  /** Límite por IP de las operaciones sobre la propia cuenta (cambio de contraseña y autenticador). */
  DEMASIADOS_INTENTOS_DE_VERIFICACION: {
    status: 429,
    code: 'DEMASIADOS_INTENTOS_DE_VERIFICACION',
    mensaje: 'Se superó el límite de intentos de verificación. Es posible volver a intentarlo dentro de 15 minutos.',
  },
} as const satisfies Record<string, DefinicionError>;
