import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  PROVEEDOR_NO_DISPONIBLE: {
    status: 409,
    code: 'ORDEN_COMPRA_PROVEEDOR_NO_DISPONIBLE',
    mensaje: 'El proveedor no existe o está inactivo y no recibe nuevas órdenes de compra.',
  },
  CONDICION_NO_DISPONIBLE: {
    status: 409,
    code: 'ORDEN_COMPRA_CONDICION_NO_DISPONIBLE',
    mensaje: 'La condición de pago no existe o está inactiva.',
  },
  VARIANTE_REPETIDA: {
    status: 409,
    code: 'ORDEN_COMPRA_VARIANTE_REPETIDA',
    mensaje: 'La variante figura en otra línea de la orden. Cada variante se incluye una sola vez.',
  },
  VARIANTE_NO_DISPONIBLE: {
    status: 409,
    code: 'ORDEN_COMPRA_VARIANTE_NO_DISPONIBLE',
    mensaje: 'La variante no existe o está inactiva, o su producto está inactivo.',
  },
  VARIANTE_DE_OTRO_PROVEEDOR: {
    status: 409,
    code: 'ORDEN_COMPRA_VARIANTE_DE_OTRO_PROVEEDOR',
    mensaje: 'El producto de la variante no tiene al proveedor de la orden entre sus proveedores.',
  },
  TIPOS_MEZCLADOS: {
    status: 409,
    code: 'ORDEN_COMPRA_TIPOS_MEZCLADOS',
    mensaje: 'Todas las líneas de una orden deben ser bienes o todas servicios.',
  },
  MONTO_MINIMO: {
    status: 409,
    code: 'ORDEN_COMPRA_MONTO_MINIMO',
    mensaje: 'El monto total de la orden es menor que el monto mínimo de compra del proveedor.',
  },
  MONTO_EXCEDIDO: {
    status: 409,
    code: 'ORDEN_COMPRA_MONTO_EXCEDIDO',
    mensaje: 'El monto total de la orden supera el importe máximo admitido.',
  },
  NO_CANCELABLE: {
    status: 409,
    code: 'ORDEN_COMPRA_NO_CANCELABLE',
    mensaje: 'Solo se cancela una orden de compra en estado Enviada.',
  },
  CON_DOCUMENTOS: {
    status: 409,
    code: 'ORDEN_COMPRA_CON_DOCUMENTOS',
    mensaje: 'La orden de compra tiene recepciones o facturas registradas y no puede cancelarse.',
  },
  NO_CERRABLE: {
    status: 409,
    code: 'ORDEN_COMPRA_NO_CERRABLE',
    mensaje: 'Solo se cierra con faltante una orden de compra en estado Parcialmente recibida.',
  },
} as const satisfies Record<string, DefinicionError>;
