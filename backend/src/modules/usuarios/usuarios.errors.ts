import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  NOMBRE_USUARIO_DUPLICADO: {
    status: 409,
    code: 'USUARIO_NOMBRE_DUPLICADO',
    mensaje: 'Ya existe un usuario con ese nombre de usuario.',
  },
  EMAIL_DUPLICADO: {
    status: 409,
    code: 'USUARIO_EMAIL_DUPLICADO',
    mensaje: 'Ya existe un usuario con ese correo electrónico.',
  },
  ROL_INACTIVO: {
    status: 409,
    code: 'USUARIO_ROL_INACTIVO',
    mensaje: 'El rol está inactivo y no puede asignarse. Debe reactivarse el rol o asignarse otro.',
  },
  PROPIO: {
    status: 409,
    code: 'USUARIO_PROPIO',
    mensaje: 'Un usuario no puede desactivar su propia cuenta.',
  },
  ULTIMO_ADMINISTRADOR: {
    status: 409,
    code: 'USUARIO_ULTIMO_ADMINISTRADOR',
    mensaje:
      'La operación dejaría al sistema sin usuarios activos con permiso para administrar usuarios y no puede realizarse.',
  },
  AUTENTICADOR_NO_ACTIVO: {
    status: 409,
    code: 'USUARIO_AUTENTICADOR_NO_ACTIVO',
    mensaje: 'El usuario no tiene activa la verificación en dos pasos.',
  },
} as const satisfies Record<string, DefinicionError>;
