import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  VENTA_NO_FACTURABLE: {
    status: 409,
    code: 'COMPROBANTE_VENTA_NO_FACTURABLE',
    mensaje: 'Solo es posible facturar una venta completada o entregada.',
  },
  VENTA_YA_FACTURADA: {
    status: 409,
    code: 'COMPROBANTE_VENTA_YA_FACTURADA',
    mensaje: 'La venta ya tiene una factura emitida.',
  },
  RECEPTOR_INCOMPLETO: {
    status: 409,
    code: 'COMPROBANTE_RECEPTOR_INCOMPLETO',
    mensaje: 'La factura A requiere el CUIT, la razón social y la condición frente al IVA del receptor.',
  },
  RECEPTOR_SIN_IDENTIFICAR: {
    status: 409,
    code: 'COMPROBANTE_RECEPTOR_SIN_IDENTIFICAR',
    mensaje: 'El importe de la factura exige identificar al comprador con su CUIT o su documento.',
  },
  SIN_COMPROBANTE_ORIGINAL: {
    status: 409,
    code: 'COMPROBANTE_SIN_ORIGINAL',
    mensaje: 'La venta no tiene un comprobante al que asociar la nota de crédito.',
  },
  NOTA_EXCEDE_ORIGINAL: {
    status: 409,
    code: 'COMPROBANTE_NOTA_EXCEDE_ORIGINAL',
    mensaje: 'El importe de la nota de crédito supera el saldo del comprobante original.',
  },
  ARCHIVO_NO_DISPONIBLE: {
    status: 409,
    code: 'COMPROBANTE_ARCHIVO_NO_DISPONIBLE',
    mensaje: 'No fue posible generar el archivo del comprobante.',
  },
  NO_REQUIERE_AUTORIZACION: {
    status: 409,
    code: 'COMPROBANTE_NO_REQUIERE_AUTORIZACION',
    mensaje: 'El comprobante no requiere la autorización de ARCA.',
  },
  AUTORIZACION_RECHAZADA: {
    status: 409,
    code: 'COMPROBANTE_AUTORIZACION_RECHAZADA',
    mensaje: 'ARCA rechazó la autorización del comprobante.',
  },
  ARCA_NO_DISPONIBLE: {
    status: 503,
    code: 'COMPROBANTE_ARCA_NO_DISPONIBLE',
    mensaje: 'ARCA no respondió la solicitud de autorización. El comprobante queda pendiente.',
  },
} as const satisfies Record<string, DefinicionError>;
