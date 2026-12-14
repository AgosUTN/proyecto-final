import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  YA_ANULADO: {
    status: 409,
    code: 'RECIBO_YA_ANULADO',
    mensaje: 'El recibo ya está anulado.',
  },
  VENTA_CANCELADA: {
    status: 409,
    code: 'RECIBO_VENTA_CANCELADA',
    mensaje: 'La venta está cancelada y sus recibos no se anulan.',
  },
  COBRO_REINTEGRADO: {
    status: 409,
    code: 'RECIBO_COBRO_REINTEGRADO',
    mensaje: 'Una nota de crédito ya reintegró parte de lo cobrado. El recibo no puede anularse.',
  },
  ARCHIVO_NO_DISPONIBLE: {
    status: 409,
    code: 'RECIBO_ARCHIVO_NO_DISPONIBLE',
    mensaje: 'El recibo requiere la razón social y el CUIT del negocio, que se completan en los datos fiscales.',
  },
} as const satisfies Record<string, DefinicionError>;
