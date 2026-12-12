import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  VARIANTE_INACTIVA: {
    status: 409,
    code: 'VENTA_VARIANTE_INACTIVA',
    mensaje: 'La variante no existe o está inactiva y no puede venderse.',
  },
  VARIANTE_SERVICIO: {
    status: 409,
    code: 'VENTA_VARIANTE_SERVICIO',
    mensaje: 'La variante corresponde a un servicio, que solo se usa en compras y no puede venderse.',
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
    mensaje: 'El canal de la venta no admite envíos.',
  },
  ENVIO_SIN_ENTREGA: {
    status: 409,
    code: 'VENTA_ENVIO_SIN_ENTREGA',
    mensaje: 'El cobro de un envío requiere el destinatario y la dirección de entrega.',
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
  GESTIONADA_EN_LA_TIENDA: {
    status: 409,
    code: 'VENTA_GESTIONADA_EN_LA_TIENDA',
    mensaje: 'La venta ingresó desde la tienda online: su cobro y su cancelación se gestionan en Tiendanube.',
  },
  REINTEGRO_RECHAZADO: {
    status: 409,
    code: 'VENTA_REINTEGRO_RECHAZADO',
    mensaje: 'El procesador de pagos no realizó el reintegro del cobro. La venta no fue cancelada.',
  },
  CLIENTE_NO_DISPONIBLE: {
    status: 409,
    code: 'VENTA_CLIENTE_NO_DISPONIBLE',
    mensaje: 'El cliente mayorista no existe o está inactivo y no puede comprar.',
  },
  CLIENTE_SIN_CONDICION_IVA: {
    status: 409,
    code: 'VENTA_CLIENTE_SIN_CONDICION_IVA',
    mensaje:
      'El cliente mayorista no tiene informada su condición frente al IVA. Debe completarse en sus datos antes de registrar la venta.',
  },
  CLIENTE_SUSPENDIDO: {
    status: 409,
    code: 'VENTA_CLIENTE_SUSPENDIDO',
    mensaje: 'El cliente mayorista tiene cuotas vencidas sin pagar y no puede comprar hasta regularizar su situación.',
  },
  LIMITE_DE_CREDITO_SUPERADO: {
    status: 409,
    code: 'VENTA_LIMITE_DE_CREDITO_SUPERADO',
    mensaje:
      'El importe a crédito de la venta supera el crédito disponible del cliente mayorista. Su registro requiere una autorización expresa.',
  },
  MEDIO_DE_PAGO_NO_ADMITIDO: {
    status: 409,
    code: 'VENTA_MEDIO_DE_PAGO_NO_ADMITIDO',
    mensaje: 'La venta mayorista no admite un medio de pago que requiere procesamiento.',
  },
  CUOTAS_NO_COINCIDEN: {
    status: 409,
    code: 'VENTA_CUOTAS_NO_COINCIDEN',
    mensaje: 'La suma de los importes de las cuotas no coincide con el total de la venta.',
  },
  VENCIMIENTO_INVALIDO: {
    status: 409,
    code: 'VENTA_VENCIMIENTO_INVALIDO',
    mensaje: 'El vencimiento de una cuota no puede ser anterior al día de la venta ni al vencimiento de la cuota anterior.',
  },
  CUOTA_NO_COBRABLE: {
    status: 409,
    code: 'VENTA_CUOTA_NO_COBRABLE',
    mensaje: 'La cuota no pertenece a una venta mayorista vigente y no admite el registro de un cobro.',
  },
  CUOTA_PAGADA: {
    status: 409,
    code: 'VENTA_CUOTA_PAGADA',
    mensaje: 'La cuota ya está pagada.',
  },
  COBRO_SUPERA_SALDO: {
    status: 409,
    code: 'VENTA_COBRO_SUPERA_SALDO',
    mensaje: 'El monto cobrado supera el saldo pendiente de la cuota.',
  },
} as const satisfies Record<string, DefinicionError>;
