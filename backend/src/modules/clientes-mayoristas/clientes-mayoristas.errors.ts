import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  CUIT_DUPLICADO: {
    status: 409,
    code: 'CLIENTE_MAYORISTA_CUIT_DUPLICADO',
    mensaje: 'Ya existe un cliente mayorista, activo o inactivo, con ese CUIT.',
  },
  CUIT_INVALIDO: {
    status: 409,
    code: 'CLIENTE_MAYORISTA_CUIT_INVALIDO',
    mensaje: 'El dígito verificador del CUIT no es válido.',
  },
  USUARIO_NO_DISPONIBLE: {
    status: 409,
    code: 'CLIENTE_MAYORISTA_USUARIO_NO_DISPONIBLE',
    mensaje: 'El usuario no existe, está inactivo o ya está asociado con otro cliente mayorista.',
  },
} as const satisfies Record<string, DefinicionError>;
