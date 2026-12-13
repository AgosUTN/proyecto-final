import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  NO_RECLAMABLE: {
    status: 409,
    code: 'COMPROMISO_PAGO_NO_RECLAMABLE',
    mensaje: 'Solo se abre un reclamo sobre un compromiso pendiente de pago.',
  },
  SIN_RECLAMO: {
    status: 409,
    code: 'COMPROMISO_PAGO_SIN_RECLAMO',
    mensaje: 'El compromiso no tiene un reclamo abierto.',
  },
} as const satisfies Record<string, DefinicionError>;
