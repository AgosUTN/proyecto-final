import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  PROVEEDOR_NO_DISPONIBLE: {
    status: 409,
    code: 'RECEPCION_PROVEEDOR_NO_DISPONIBLE',
    mensaje: 'El proveedor no existe o está inactivo.',
  },
  REMITO_DUPLICADO: {
    status: 409,
    code: 'RECEPCION_REMITO_DUPLICADO',
    mensaje: 'Ya existe una recepción con ese número de remito para el proveedor.',
  },
  FECHA_FUTURA: {
    status: 409,
    code: 'RECEPCION_FECHA_FUTURA',
    mensaje: 'La fecha de recepción no puede ser posterior al día de hoy.',
  },
  SIN_ORDEN_NO_PERMITIDA: {
    status: 409,
    code: 'RECEPCION_SIN_ORDEN_NO_PERMITIDA',
    mensaje: 'La recepción debe asociarse con al menos una orden de compra o una factura.',
  },
  ASOCIACION_MIXTA: {
    status: 409,
    code: 'RECEPCION_ASOCIACION_MIXTA',
    mensaje: 'La recepción se registra contra órdenes de compra o contra facturas, pero no contra ambas.',
  },
  FACTURA_NO_DISPONIBLE: {
    status: 409,
    code: 'RECEPCION_FACTURA_NO_DISPONIBLE',
    mensaje: 'La factura no es del proveedor o no tiene mercadería pendiente de recibir.',
  },
  FACTURA_SIN_LINEAS: {
    status: 409,
    code: 'RECEPCION_FACTURA_SIN_LINEAS',
    mensaje: 'Cada factura asociada debe tener al menos una línea en la recepción.',
  },
  LINEA_FACTURA_INVALIDA: {
    status: 409,
    code: 'RECEPCION_LINEA_FACTURA_INVALIDA',
    mensaje: 'La línea no corresponde a una línea de las facturas asociadas con esa variante.',
  },
  ORDEN_NO_DISPONIBLE: {
    status: 409,
    code: 'RECEPCION_ORDEN_NO_DISPONIBLE',
    mensaje:
      'La orden de compra no es del proveedor, no es de bienes o no tiene cantidades por recibir.',
  },
  ORDEN_SIN_LINEAS: {
    status: 409,
    code: 'RECEPCION_ORDEN_SIN_LINEAS',
    mensaje: 'Cada orden de compra asociada debe tener al menos una línea en la recepción.',
  },
  LINEA_ORDEN_INVALIDA: {
    status: 409,
    code: 'RECEPCION_LINEA_ORDEN_INVALIDA',
    mensaje: 'La línea no corresponde a una línea de las órdenes asociadas con esa variante.',
  },
  VARIANTE_NO_DISPONIBLE: {
    status: 409,
    code: 'RECEPCION_VARIANTE_NO_DISPONIBLE',
    mensaje: 'La variante no existe, está inactiva, no es de un bien o su producto no es del proveedor.',
  },
  VARIANTE_EN_ORDEN: {
    status: 409,
    code: 'RECEPCION_VARIANTE_EN_ORDEN',
    mensaje: 'La variante figura en una orden asociada: la línea debe indicar su línea de orden.',
  },
  LINEA_REPETIDA: {
    status: 409,
    code: 'RECEPCION_LINEA_REPETIDA',
    mensaje: 'El ítem ya tiene una línea en ese estado. Cada ítem admite una línea por estado.',
  },
  LINEA_SIN_CANTIDAD: {
    status: 409,
    code: 'RECEPCION_LINEA_SIN_CANTIDAD',
    mensaje: 'La línea debe informar una cantidad del remito o una cantidad recibida mayor que 0.',
  },
  REMITO_EN_OTRA_LINEA: {
    status: 409,
    code: 'RECEPCION_REMITO_EN_OTRA_LINEA',
    mensaje:
      'La cantidad del remito se informa en la línea conforme del ítem o, si no la tiene, en la primera no conforme.',
  },
  SOBRANTE_NO_ADMITIDO: {
    status: 409,
    code: 'RECEPCION_SOBRANTE_NO_ADMITIDO',
    mensaje:
      'La cantidad recibida supera la del remito y lo que admite la tolerancia de cantidad de la orden de compra.',
  },
  TOLERANCIA_SUPERADA: {
    status: 409,
    code: 'RECEPCION_TOLERANCIA_SUPERADA',
    mensaje:
      'La recepción supera la tolerancia de cantidad. Solo se registra con el permiso para aprobar tolerancias y un motivo.',
  },
  MOTIVO_APROBACION_REQUERIDO: {
    status: 409,
    code: 'RECEPCION_MOTIVO_APROBACION_REQUERIDO',
    mensaje: 'La recepción supera la tolerancia de cantidad: el motivo de la aprobación es obligatorio.',
  },
  REMITO_FORMATO: {
    status: 409,
    code: 'RECEPCION_REMITO_FORMATO',
    mensaje: 'El archivo del remito debe ser un PDF o una imagen JPG, PNG o WebP.',
  },
  REMITO_YA_ADJUNTO: {
    status: 409,
    code: 'RECEPCION_REMITO_YA_ADJUNTO',
    mensaje: 'La recepción ya tiene el archivo del remito adjunto.',
  },
  SIN_INCIDENCIA: {
    status: 409,
    code: 'RECEPCION_LINEA_SIN_INCIDENCIA',
    mensaje: 'La línea es conforme y no tiene faltante: no hay incidencia para resolver.',
  },
  YA_RESUELTA: {
    status: 409,
    code: 'RECEPCION_LINEA_RESUELTA',
    mensaje: 'La incidencia de la línea ya tiene una resolución, que no se modifica.',
  },
  RESOLUCION_NO_PERMITIDA: {
    status: 409,
    code: 'RECEPCION_RESOLUCION_NO_PERMITIDA',
    mensaje: 'La resolución no corresponde a la incidencia de la línea.',
  },
  FECHA_COMPROMETIDA_ANTERIOR: {
    status: 409,
    code: 'RECEPCION_FECHA_COMPROMETIDA_ANTERIOR',
    mensaje: 'La fecha de entrega comprometida no puede ser anterior al día de hoy.',
  },
  ORDEN_CERRADA: {
    status: 409,
    code: 'RECEPCION_ORDEN_CERRADA',
    mensaje: 'La orden de compra de la línea ya no admite remitos: la reposición no puede esperarse.',
  },
} as const satisfies Record<string, DefinicionError>;
