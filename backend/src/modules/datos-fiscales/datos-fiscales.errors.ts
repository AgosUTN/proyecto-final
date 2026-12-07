import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  INCOMPLETOS: {
    status: 409,
    code: 'DATOS_FISCALES_INCOMPLETOS',
    mensaje: 'El CUIT y la razón social del negocio son necesarios para registrar ventas.',
  },
} as const satisfies Record<string, DefinicionError>;
