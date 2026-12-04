import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  NOMBRE_DUPLICADO: {
    status: 409,
    code: 'ROL_NOMBRE_DUPLICADO',
    mensaje: 'Ya existe un rol con ese nombre.',
  },
  CON_USUARIOS_ACTIVOS: {
    status: 409,
    code: 'ROL_CON_USUARIOS_ACTIVOS',
    mensaje: 'El rol tiene usuarios activos y no puede desactivarse. Primero deben asignarse esos usuarios a otro rol.',
  },
  ULTIMO_ADMINISTRADOR: {
    status: 409,
    code: 'ROL_ULTIMO_ADMINISTRADOR',
    mensaje:
      'El rol es el último rol activo con permiso para administrar usuarios que tiene usuarios activos y no puede ' +
      'perder ese permiso.',
  },
} as const satisfies Record<string, DefinicionError>;
