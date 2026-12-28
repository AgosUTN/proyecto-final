import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  PROVEEDOR_NO_DISPONIBLE: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_PROVEEDOR_NO_DISPONIBLE',
    mensaje: 'El proveedor no existe o está inactivo y no admite facturas nuevas.',
  },
  REPETIDO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_REPETIDO',
    mensaje: 'Ya existe un comprobante del proveedor con ese tipo, letra, punto de venta y número, vigente o anulado.',
  },
  FECHA_FUTURA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_FECHA_FUTURA',
    mensaje: 'La fecha de emisión no puede ser posterior al día de hoy.',
  },
  TOTAL_NO_COINCIDE: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_TOTAL_NO_COINCIDE',
    mensaje: 'El importe total debe ser la suma del neto, el IVA, el exento y las percepciones.',
  },
  LINEAS_NO_COINCIDEN: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_LINEAS_NO_COINCIDEN',
    mensaje: 'La suma de los subtotales de las líneas debe ser igual al importe neto más el exento.',
  },
  MONTO_EXCEDIDO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_MONTO_EXCEDIDO',
    mensaje: 'El subtotal de la línea supera el importe máximo admitido.',
  },
  ASOCIACION_MIXTA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_ASOCIACION_MIXTA',
    mensaje: 'La factura se registra contra su orden de compra o contra remitos, pero no contra ambos.',
  },
  ORDEN_NO_DISPONIBLE: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_ORDEN_NO_DISPONIBLE',
    mensaje: 'La orden de compra no es del proveedor o no tiene cantidades por facturar.',
  },
  REMITO_NO_DISPONIBLE: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_REMITO_NO_DISPONIBLE',
    mensaje: 'El remito no es del proveedor o no tiene mercadería sin facturar.',
  },
  REMITO_SIN_LINEAS: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_REMITO_SIN_LINEAS',
    mensaje: 'Cada remito asociado debe tener al menos una línea en la factura.',
  },
  SIN_ORDEN_NO_PERMITIDA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_SIN_ORDEN_NO_PERMITIDA',
    mensaje: 'La factura debe corresponder a una orden de compra. Registrarla sin orden requiere un permiso propio.',
  },
  VARIAS_ORDENES: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_VARIAS_ORDENES',
    mensaje: 'Una factura corresponde a una sola orden de compra.',
  },
  LINEA_ORDEN_INVALIDA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_LINEA_ORDEN_INVALIDA',
    mensaje: 'La línea no corresponde a una línea de la orden de compra con esa variante.',
  },
  LINEA_REMITO_INVALIDA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_LINEA_REMITO_INVALIDA',
    mensaje: 'La línea no figura en los remitos asociados.',
  },
  VARIANTE_NO_DISPONIBLE: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_VARIANTE_NO_DISPONIBLE',
    mensaje: 'La variante no existe, está inactiva o su producto no es del proveedor.',
  },
  VARIANTE_EN_ORDEN: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_VARIANTE_EN_ORDEN',
    mensaje: 'La variante figura en la orden de compra: la línea debe indicar su línea de orden.',
  },
  TIPO_DISTINTO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_TIPO_DISTINTO',
    mensaje: 'La variante no es del mismo tipo, bien o servicio, que las líneas de la orden de compra.',
  },
  BIEN_SIN_REMITO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_BIEN_SIN_REMITO',
    mensaje: 'Una factura sin orden de compra ni remito solo admite servicios.',
  },
  LINEA_REPETIDA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_LINEA_REPETIDA',
    mensaje: 'El ítem figura en otra línea de la factura. Cada uno se incluye una sola vez.',
  },
  CONDICION_NO_DISPONIBLE: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_CONDICION_NO_DISPONIBLE',
    mensaje: 'Una factura sin orden de compra requiere una condición de pago activa.',
  },
  TOLERANCIA_SUPERADA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_TOLERANCIA_SUPERADA',
    mensaje:
      'La factura supera las tolerancias de compra. Solo se registra con el permiso para aprobar tolerancias y un motivo.',
  },
  MOTIVO_APROBACION_REQUERIDO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_MOTIVO_APROBACION_REQUERIDO',
    mensaje: 'La factura supera las tolerancias de compra: el motivo de la aprobación es obligatorio.',
  },
  FACTURA_NO_ACREDITABLE: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_FACTURA_NO_ACREDITABLE',
    mensaje: 'La factura no existe o está anulada y no admite notas de crédito.',
  },
  IMPORTE_ACREDITABLE_SUPERADO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_IMPORTE_ACREDITABLE_SUPERADO',
    mensaje: 'La suma de las notas de crédito no puede superar el importe total de la factura.',
  },
  LINEA_FACTURA_INVALIDA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_LINEA_FACTURA_INVALIDA',
    mensaje: 'La línea no corresponde a una línea de la factura.',
  },
  CANTIDAD_ACREDITABLE_SUPERADA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_CANTIDAD_ACREDITABLE_SUPERADA',
    mensaje: 'Las unidades acreditadas no pueden superar las facturadas en la línea.',
  },
  INCIDENCIA_NO_DISPONIBLE: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_INCIDENCIA_NO_DISPONIBLE',
    mensaje: 'La incidencia no espera una nota de crédito o no corresponde a la línea de la factura.',
  },
  CANTIDAD_INCIDENCIA_SUPERADA: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_CANTIDAD_INCIDENCIA_SUPERADA',
    mensaje: 'La cantidad supera las unidades de la incidencia.',
  },
  YA_ANULADO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_YA_ANULADO',
    mensaje: 'El comprobante ya está anulado.',
  },
  CON_PAGOS: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_CON_PAGOS',
    mensaje: 'La factura tiene compromisos pagados y no puede anularse.',
  },
  CON_NOTAS: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_CON_NOTAS',
    mensaje: 'La factura tiene notas de crédito vigentes, que deben anularse antes que ella.',
  },
  CON_REMITOS: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_CON_REMITOS',
    mensaje: 'La factura tiene remitos registrados contra ella y solo se corrige con notas de crédito.',
  },
  SALDO_UTILIZADO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_SALDO_UTILIZADO',
    mensaje: 'El saldo a favor disponible del proveedor es menor que el importe de la nota de crédito.',
  },
  ARCHIVO_FORMATO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_ARCHIVO_FORMATO',
    mensaje: 'El archivo del comprobante debe ser un PDF o una imagen JPG, PNG o WebP.',
  },
  ARCHIVO_YA_ADJUNTO: {
    status: 409,
    code: 'COMPROBANTE_PROVEEDOR_ARCHIVO_YA_ADJUNTO',
    mensaje: 'El comprobante ya tiene su archivo adjunto.',
  },
} as const satisfies Record<string, DefinicionError>;
