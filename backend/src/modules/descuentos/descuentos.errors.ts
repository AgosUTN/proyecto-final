import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  SERVICIO: {
    status: 409,
    code: 'DESCUENTO_SERVICIO',
    mensaje: 'Un producto de tipo servicio no se vende y no admite descuentos.',
  },
  FECHA_FIN_PASADA: {
    status: 409,
    code: 'DESCUENTO_FECHA_FIN_PASADA',
    mensaje: 'La fecha de fin no puede ser anterior al día de hoy.',
  },
  CANCELADO: {
    status: 409,
    code: 'DESCUENTO_CANCELADO',
    mensaje: 'El descuento está cancelado y no admite modificaciones.',
  },
  FINALIZADO: {
    status: 409,
    code: 'DESCUENTO_FINALIZADO',
    mensaje: 'El descuento finalizó y no admite modificaciones.',
  },
} as const satisfies Record<string, DefinicionError>;
