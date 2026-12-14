import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  VENTA_NO_ENTREGADA: {
    status: 409,
    code: 'DEVOLUCION_VENTA_NO_ENTREGADA',
    mensaje: 'Solo se solicita la devolución de una venta entregada o con una devolución parcial.',
  },
  LINEA_AJENA: {
    status: 409,
    code: 'DEVOLUCION_LINEA_AJENA',
    mensaje: 'La línea indicada no pertenece a la venta.',
  },
  CANTIDAD_EXCEDIDA: {
    status: 409,
    code: 'DEVOLUCION_CANTIDAD_EXCEDIDA',
    mensaje: 'La cantidad supera lo que queda por devolver de la línea.',
  },
  FUERA_DE_PLAZO: {
    status: 409,
    code: 'DEVOLUCION_FUERA_DE_PLAZO',
    mensaje: 'El plazo para devolver por este motivo venció según la política de devolución.',
  },
  NO_EVALUABLE: {
    status: 409,
    code: 'DEVOLUCION_NO_EVALUABLE',
    mensaje: 'Solo se evalúa una devolución pendiente de aprobación.',
  },
  NO_RECIBIBLE: {
    status: 409,
    code: 'DEVOLUCION_NO_RECIBIBLE',
    mensaje: 'Solo se recibe una devolución aprobada.',
  },
  NO_PROCESABLE: {
    status: 409,
    code: 'DEVOLUCION_NO_PROCESABLE',
    mensaje: 'Solo se reintegra una devolución recibida.',
  },
  METODO_NO_DISPONIBLE: {
    status: 409,
    code: 'DEVOLUCION_METODO_NO_DISPONIBLE',
    mensaje: 'El método de reintegro no está disponible para esta venta.',
  },
  VENTA_PENDIENTE_FACTURACION: {
    status: 409,
    code: 'DEVOLUCION_VENTA_PENDIENTE_FACTURACION',
    mensaje: 'La venta está pendiente de facturación. Se requiere emitir su factura antes del reintegro.',
  },
  REINTEGRO_RECHAZADO: {
    status: 409,
    code: 'DEVOLUCION_REINTEGRO_RECHAZADO',
    mensaje: 'El procesador de pagos rechazó el reintegro. Se puede reintentar o elegir otro método.',
  },
  SIN_REINTEGRO_PENDIENTE: {
    status: 409,
    code: 'DEVOLUCION_SIN_REINTEGRO_PENDIENTE',
    mensaje: 'La devolución no tiene un reintegro pendiente.',
  },
  SIN_NOTA_PENDIENTE: {
    status: 409,
    code: 'DEVOLUCION_SIN_NOTA_PENDIENTE',
    mensaje: 'Solo se emite de nuevo la nota de crédito de una devolución procesada cuya nota se anuló.',
  },
  VENTA_CON_DEVOLUCIONES: {
    status: 409,
    code: 'DEVOLUCION_EN_CURSO',
    mensaje: 'La venta tiene devoluciones en curso. Para cancelarla, deben rechazarse o procesarse antes.',
  },
} as const satisfies Record<string, DefinicionError>;
