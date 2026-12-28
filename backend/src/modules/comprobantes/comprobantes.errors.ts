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
    mensaje: 'La factura A requiere el CUIT, la razón social, la condición frente al IVA y el domicilio del receptor.',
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
  NO_ANULABLE: {
    status: 409,
    code: 'COMPROBANTE_NO_ANULABLE',
    mensaje:
      'Solo se anulan las facturas y las notas de crédito pendientes de autorización. Un comprobante autorizado se ' +
      'anula con una nota de crédito.',
  },
  CON_NOTAS: {
    status: 409,
    code: 'COMPROBANTE_CON_NOTAS',
    mensaje: 'La factura tiene notas de crédito asociadas, que deben anularse antes.',
  },
  YA_AUTORIZADO: {
    status: 409,
    code: 'COMPROBANTE_YA_AUTORIZADO',
    mensaje: 'ARCA ya había autorizado el comprobante. Se registró su CAE y el comprobante no se anula.',
  },
  NUMERO_EN_CONFLICTO: {
    status: 409,
    code: 'COMPROBANTE_NUMERO_EN_CONFLICTO',
    mensaje: 'ARCA tiene autorizado otro comprobante con el mismo número. El comprobante no se anula.',
  },
  CONSULTA_NO_DISPONIBLE: {
    status: 503,
    code: 'COMPROBANTE_CONSULTA_NO_DISPONIBLE',
    mensaje: 'ARCA no respondió la consulta del comprobante. Sin esa confirmación, el comprobante no se anula.',
  },
  VENTA_NO_CANCELADA: {
    status: 409,
    code: 'COMPROBANTE_VENTA_NO_CANCELADA',
    mensaje: 'La nota de crédito por el saldo se emite solo para una venta cancelada.',
  },
  VENTA_CON_NOTAS: {
    status: 409,
    code: 'COMPROBANTE_VENTA_CON_NOTAS',
    mensaje: 'La venta tiene una nota de crédito sobre su ticket y ya no se factura.',
  },
  NOTA_VENTA_NO_ADMITE: {
    status: 409,
    code: 'COMPROBANTE_NOTA_VENTA_NO_ADMITE',
    mensaje: 'Solo se emiten notas de crédito de una venta completada o entregada que no esté cancelada.',
  },
  NOTA_FACTURA_PENDIENTE: {
    status: 409,
    code: 'COMPROBANTE_NOTA_FACTURA_PENDIENTE',
    mensaje: 'La factura está pendiente de autorización de ARCA. La nota de crédito requiere una factura autorizada.',
  },
  NOTA_SIN_FACTURA: {
    status: 409,
    code: 'COMPROBANTE_NOTA_SIN_FACTURA',
    mensaje: 'La venta está pendiente de facturación. La nota de crédito se emite sobre su factura.',
  },
  NOTA_CANTIDAD_INVALIDA: {
    status: 409,
    code: 'COMPROBANTE_NOTA_CANTIDAD_INVALIDA',
    mensaje: 'La cantidad supera las unidades que resta devolver del producto.',
  },
  NOTA_ENVIO_NO_CORRESPONDE: {
    status: 409,
    code: 'COMPROBANTE_NOTA_ENVIO_NO_CORRESPONDE',
    mensaje: 'La venta no tiene un envío cobrado o ya se acreditó.',
  },
  NOTA_SIN_IMPORTE: {
    status: 409,
    code: 'COMPROBANTE_NOTA_SIN_IMPORTE',
    mensaje: 'Los productos indicados no tienen un importe para acreditar.',
  },
  REINTEGRO_REQUERIDO: {
    status: 409,
    code: 'COMPROBANTE_REINTEGRO_REQUERIDO',
    mensaje: 'La nota de crédito deja un importe a favor del cliente y requiere la forma de reintegro.',
  },
  REINTEGRO_NO_ADMITIDO: {
    status: 409,
    code: 'COMPROBANTE_REINTEGRO_NO_ADMITIDO',
    mensaje: 'La forma de reintegro no corresponde al cobro de la venta.',
  },
  REINTEGRO_SUPERA_COBRO: {
    status: 409,
    code: 'COMPROBANTE_REINTEGRO_SUPERA_COBRO',
    mensaje: 'El importe supera lo que cobró el procesador de pagos. El reintegro requiere otra forma.',
  },
  REINTEGRO_RECHAZADO: {
    status: 409,
    code: 'COMPROBANTE_REINTEGRO_RECHAZADO',
    mensaje: 'El procesador de pagos no reintegró el importe. El reintegro sigue pendiente.',
  },
  SIN_REINTEGRO_PENDIENTE: {
    status: 409,
    code: 'COMPROBANTE_SIN_REINTEGRO_PENDIENTE',
    mensaje: 'La nota de crédito no tiene un reintegro pendiente.',
  },
  NOTA_REINTEGRADA: {
    status: 409,
    code: 'COMPROBANTE_NOTA_REINTEGRADA',
    mensaje: 'El procesador de pagos ya reintegró el importe de la nota de crédito, que no se anula.',
  },
  NOTA_SIN_STOCK: {
    status: 409,
    code: 'COMPROBANTE_NOTA_SIN_STOCK',
    mensaje: 'Las unidades que la nota de crédito devolvió al stock ya no están disponibles. La nota no se anula.',
  },
  SIN_SALDO: {
    status: 409,
    code: 'COMPROBANTE_SIN_SALDO',
    mensaje: 'El comprobante original ya tiene notas de crédito por todo su importe.',
  },
} as const satisfies Record<string, DefinicionError>;
