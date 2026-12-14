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
  YA_PAGADO: {
    status: 409,
    code: 'COMPROMISO_PAGO_YA_PAGADO',
    mensaje: 'El compromiso ya está pagado.',
  },
  EN_RECLAMO: {
    status: 409,
    code: 'COMPROMISO_PAGO_EN_RECLAMO',
    mensaje: 'El compromiso está en reclamo y no puede pagarse hasta resolverlo.',
  },
  FECHA_FUTURA: {
    status: 409,
    code: 'COMPROMISO_PAGO_FECHA_FUTURA',
    mensaje: 'La fecha de pago no puede ser posterior al día de hoy.',
  },
  FECHA_ANTERIOR: {
    status: 409,
    code: 'COMPROMISO_PAGO_FECHA_ANTERIOR',
    mensaje: 'La fecha de pago no puede ser anterior a la emisión de la factura.',
  },
  SALDO_EXCEDIDO: {
    status: 409,
    code: 'COMPROMISO_PAGO_SALDO_EXCEDIDO',
    mensaje: 'El saldo a favor aplicado no puede superar el total que se paga.',
  },
  SALDO_INSUFICIENTE: {
    status: 409,
    code: 'COMPROMISO_PAGO_SALDO_INSUFICIENTE',
    mensaje: 'El proveedor no tiene ese saldo a favor disponible.',
  },
  METODO_NO_ACEPTADO: {
    status: 409,
    code: 'COMPROMISO_PAGO_METODO_NO_ACEPTADO',
    mensaje: 'El método de pago no es uno de los que acepta el proveedor.',
  },
} as const satisfies Record<string, DefinicionError>;
