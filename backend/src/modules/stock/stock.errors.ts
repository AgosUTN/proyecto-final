import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  NEGATIVO: {
    status: 409,
    code: 'STOCK_NEGATIVO',
    mensaje: 'La operación dejaría el stock disponible de la variante en un valor negativo.',
  },
  SIN_DIFERENCIA: {
    status: 409,
    code: 'STOCK_SIN_DIFERENCIA',
    mensaje: 'La cantidad contada coincide con el stock disponible y no genera un ajuste.',
  },
} as const satisfies Record<string, DefinicionError>;
