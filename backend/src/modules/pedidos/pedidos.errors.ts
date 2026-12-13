import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  NO_PREPARABLE: {
    status: 409,
    code: 'PEDIDO_NO_PREPARABLE',
    mensaje: 'Solo un pedido pendiente de preparación se prepara.',
  },
  SIN_BULTOS: {
    status: 409,
    code: 'PEDIDO_SIN_BULTOS',
    mensaje: 'El pedido requiere al menos un bulto para quedar preparado.',
  },
  BULTOS_NO_EDITABLES: {
    status: 409,
    code: 'PEDIDO_BULTOS_NO_EDITABLES',
    mensaje: 'Los bultos se modifican solo mientras el pedido está pendiente de preparación.',
  },
  VALOR_DECLARADO_EXCEDIDO: {
    status: 409,
    code: 'PEDIDO_VALOR_DECLARADO_EXCEDIDO',
    mensaje: 'La suma de los valores declarados supera el importe de las líneas de la venta.',
  },
  NO_DESPACHABLE: {
    status: 409,
    code: 'PEDIDO_NO_DESPACHABLE',
    mensaje: 'Solo un pedido preparado se despacha.',
  },
  NO_ENTREGABLE: {
    status: 409,
    code: 'PEDIDO_NO_ENTREGABLE',
    mensaje: 'Solo un pedido despachado registra su entrega o su falta de entrega.',
  },
  NO_REINTENTABLE: {
    status: 409,
    code: 'PEDIDO_NO_REINTENTABLE',
    mensaje: 'Solo un pedido no entregado se despacha nuevamente.',
  },
  NO_EDITABLE: {
    status: 409,
    code: 'PEDIDO_NO_EDITABLE',
    mensaje: 'Un pedido entregado o cancelado no se modifica.',
  },
  FECHA_ESTIMADA_NO_EDITABLE: {
    status: 409,
    code: 'PEDIDO_FECHA_ESTIMADA_NO_EDITABLE',
    mensaje: 'La fecha de entrega estimada se modifica solo hasta el despacho.',
  },
  ENVIO_ANTES_DEL_DESPACHO: {
    status: 409,
    code: 'PEDIDO_ENVIO_ANTES_DEL_DESPACHO',
    mensaje: 'El código de seguimiento y el costo del operador se registran desde el despacho.',
  },
  DESPACHADO: {
    status: 409,
    code: 'PEDIDO_DESPACHADO',
    mensaje: 'La venta tiene su pedido despachado o entregado y no puede cancelarse.',
  },
} as const satisfies Record<string, DefinicionError>;
