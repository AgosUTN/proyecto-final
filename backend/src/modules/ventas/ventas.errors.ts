import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  VARIANTE_INACTIVA: {
    status: 409,
    code: 'VENTA_VARIANTE_INACTIVA',
    mensaje: 'La variante no existe o está inactiva y no puede venderse.',
  },
  PRODUCTO_SIN_PRECIO: {
    status: 409,
    code: 'VENTA_PRODUCTO_SIN_PRECIO',
    mensaje: 'El producto no tiene un precio de venta vigente.',
  },
  STOCK_INSUFICIENTE: {
    status: 409,
    code: 'VENTA_STOCK_INSUFICIENTE',
    mensaje: 'El stock disponible de la variante no alcanza para la cantidad indicada.',
  },
  TOTAL_INVALIDO: {
    status: 409,
    code: 'VENTA_TOTAL_INVALIDO',
    mensaje: 'El total de la venta debe ser mayor que cero.',
  },
  ENVIO_NO_CORRESPONDE: {
    status: 409,
    code: 'VENTA_ENVIO_NO_CORRESPONDE',
    mensaje: 'El canal de la venta no admite el cobro de un envío.',
  },
  RECEPTOR_SIN_IDENTIFICAR: {
    status: 409,
    code: 'VENTA_RECEPTOR_SIN_IDENTIFICAR',
    mensaje: 'El importe de la venta exige identificar al comprador con su CUIT o su documento para facturarla.',
  },
  ESTADO_INVALIDO: {
    status: 409,
    code: 'VENTA_ESTADO_INVALIDO',
    mensaje: 'El estado de la venta no admite la operación.',
  },
  COBRO_EN_PROCESO: {
    status: 409,
    code: 'VENTA_COBRO_EN_PROCESO',
    mensaje: 'La venta tiene un cobro en proceso. Debe confirmarse su resultado antes de continuar.',
  },
  SIN_COBRO_EN_PROCESO: {
    status: 409,
    code: 'VENTA_SIN_COBRO_EN_PROCESO',
    mensaje: 'La venta no tiene un cobro en proceso. Debe seleccionarse un medio de pago o cancelarse la venta.',
  },
  COBRO_RECHAZADO: {
    status: 409,
    code: 'VENTA_COBRO_RECHAZADO',
    mensaje: 'El procesador de pagos rechazó el cobro. Debe seleccionarse otro medio de pago o cancelarse la venta.',
  },
  NO_CANCELABLE: {
    status: 409,
    code: 'VENTA_NO_CANCELABLE',
    mensaje: 'La venta ya fue cancelada o tiene devoluciones y no admite cancelación.',
  },
  PEDIDO_ENTREGADO: {
    status: 409,
    code: 'VENTA_PEDIDO_ENTREGADO',
    mensaje: 'La venta tiene un pedido entregado. Solo es posible revertirla con una devolución.',
  },
  REINTEGRO_RECHAZADO: {
    status: 409,
    code: 'VENTA_REINTEGRO_RECHAZADO',
    mensaje: 'El procesador de pagos no realizó el reintegro del cobro. La venta no fue cancelada.',
  },
} as const satisfies Record<string, DefinicionError>;
