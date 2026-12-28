import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './pedidos.controller';
import { bultoPropuestoDto, pedidoDetalleDto, pedidoFilaDto } from './pedidos.dto';
import { ERRORES } from './pedidos.errors';
import { bultosSchema, despachoSchema, pedidoEdicionSchema, pedidoPaginaSchema } from './pedidos.schemas';

export const pedidosRouter = Router();

const permiso = requirePermission('pedidos:gestionar');
const conId = validar({ params: idParamsSchema });

pedidosRouter.get('/', permiso, validar({ query: pedidoPaginaSchema }), controller.listar);
pedidosRouter.get('/:id', permiso, conId, controller.obtener);
pedidosRouter.get('/:id/bulto-propuesto', permiso, conId, controller.bultoPropuesto);
pedidosRouter.put('/:id', permiso, validar({ params: idParamsSchema, body: pedidoEdicionSchema }), controller.actualizar);
pedidosRouter.put(
  '/:id/bultos',
  permiso,
  validar({ params: idParamsSchema, body: bultosSchema }),
  controller.reemplazarBultos,
);
pedidosRouter.post('/:id/preparar', permiso, conId, controller.preparar);
pedidosRouter.post('/:id/despachar', permiso, validar({ params: idParamsSchema, body: despachoSchema }), controller.despachar);
pedidosRouter.post('/:id/entregar', permiso, conId, controller.entregar);
pedidosRouter.post('/:id/no-entregado', permiso, conId, controller.noEntregado);
pedidosRouter.post('/:id/reintentar', permiso, conId, controller.reintentar);

const detalle = (descripcion: string) => ({ status: 200, descripcion, esquema: respuestaDatos(pedidoDetalleDto) });

export const pedidosOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar los pedidos',
    descripcion:
      'Búsqueda por destinatario, localidad, código de seguimiento o número de venta (`q`). Filtros por estado y ' +
      'operador logístico. Cada pedido informa si está demorado: su fecha estimada pasó y no se entregó ni se canceló.',
    permiso: 'pedidos:gestionar',
    query: pedidoPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de pedidos.', esquema: respuestaPagina(pedidoFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un pedido',
    descripcion: 'Destinatario, destino, fechas, líneas de la venta y bultos.',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    respuesta: detalle('Detalle del pedido.'),
  },
  {
    metodo: 'get',
    ruta: '/:id/bulto-propuesto',
    resumen: 'Proponer el bulto del pedido',
    descripcion:
      'RNS-ENV-15: peso estimado (peso unitario por cantidad), la mayor de cada medida entre las variantes de la venta ' +
      'y, como valor declarado, la suma de los subtotales de las líneas. Un dato sin valor en el catálogo queda vacío.',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Bulto propuesto.', esquema: respuestaDatos(bultoPropuestoDto) },
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Modificar un pedido',
    descripcion:
      'La fecha de entrega estimada se modifica hasta el despacho; el código de seguimiento y el costo del operador, ' +
      'desde el despacho (RNS-ENV-12). Un pedido entregado o cancelado no se modifica.',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    body: pedidoEdicionSchema,
    respuesta: detalle('Pedido modificado.'),
    errores: [ERRORES.NO_EDITABLE, ERRORES.FECHA_ESTIMADA_NO_EDITABLE, ERRORES.ENVIO_ANTES_DEL_DESPACHO],
  },
  {
    metodo: 'put',
    ruta: '/:id/bultos',
    resumen: 'Reemplazar los bultos de un pedido',
    descripcion:
      'Solo con el pedido PENDIENTE_PREPARACION. Hasta 20 bultos, con peso y medidas mayores que 0. La suma de los ' +
      'valores declarados no supera la de los subtotales de las líneas (RNS-ENV-09).',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    body: bultosSchema,
    respuesta: detalle('Bultos registrados.'),
    errores: [ERRORES.BULTOS_NO_EDITABLES, ERRORES.VALOR_DECLARADO_EXCEDIDO],
  },
  {
    metodo: 'post',
    ruta: '/:id/preparar',
    resumen: 'Confirmar la preparación de un pedido',
    descripcion:
      'PENDIENTE_PREPARACION → PREPARADO, con al menos un bulto (RNS-ENV-08). Registra la fecha y a quien la confirma ' +
      '(RNS-ENV-07).',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    respuesta: detalle('Pedido preparado.'),
    errores: [ERRORES.NO_PREPARABLE, ERRORES.SIN_BULTOS],
  },
  {
    metodo: 'post',
    ruta: '/:id/despachar',
    resumen: 'Despachar un pedido',
    descripcion:
      'PREPARADO → DESPACHADO, después de la verificación física de la mercadería (RNS-ENV-13). Registra la fecha, el ' +
      'operador logístico y, si ya se conocen, el código de seguimiento y el costo del operador.',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    body: despachoSchema,
    respuesta: detalle('Pedido despachado.'),
    errores: [ERRORES.NO_DESPACHABLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/entregar',
    resumen: 'Registrar la entrega de un pedido',
    descripcion: 'DESPACHADO → ENTREGADO, con la fecha de entrega. La venta pasa a ENTREGADA en el mismo acto (RNS-ENV-16).',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    respuesta: detalle('Pedido entregado.'),
    errores: [ERRORES.NO_ENTREGABLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/no-entregado',
    resumen: 'Registrar que un pedido no se entregó',
    descripcion:
      'DESPACHADO → NO_ENTREGADO. Se despacha nuevamente con `reintentar` o, si la mercadería volvió al negocio, se ' +
      'cancela su venta.',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    respuesta: detalle('Pedido no entregado.'),
    errores: [ERRORES.NO_ENTREGABLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/reintentar',
    resumen: 'Despachar nuevamente un pedido no entregado',
    descripcion: 'NO_ENTREGADO → DESPACHADO, con la nueva fecha de despacho.',
    permiso: 'pedidos:gestionar',
    params: idParamsSchema,
    respuesta: detalle('Pedido despachado nuevamente.'),
    errores: [ERRORES.NO_REINTENTABLE],
  },
];
