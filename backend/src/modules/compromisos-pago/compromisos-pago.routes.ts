import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './compromisos-pago.controller';
import { compromisoPagoDetalleDto, compromisoPagoFilaDto } from './compromisos-pago.dto';
import { ERRORES } from './compromisos-pago.errors';
import { compromisoPagoPaginaSchema, reclamoAltaSchema } from './compromisos-pago.schemas';

export const compromisosPagoRouter = Router();

compromisosPagoRouter.get(
  '/',
  requirePermission('compras:gestionar'),
  validar({ query: compromisoPagoPaginaSchema }),
  controller.listar,
);
compromisosPagoRouter.get(
  '/:id',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
compromisosPagoRouter.post(
  '/:id/reclamo',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema, body: reclamoAltaSchema }),
  controller.abrirReclamo,
);
compromisosPagoRouter.post(
  '/:id/reclamo/resolver',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.resolverReclamo,
);

export const compromisosPagoOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar los compromisos de pago',
    descripcion:
      'Cada compromiso es una cuota de una factura imputada y se identifica con ella: «FA-A 0001-00001234 · 2/3». ' +
      'Búsqueda por razón social del proveedor o número de la factura (`q`). Filtros por proveedor, factura, rango de ' +
      'días de vencimiento (`desde` y `hasta`, inclusive) y estado: los guardados, VENCIDO y POR_VENCER, que alcanzan ' +
      'también a los que están en reclamo. El interés por mora se calcula al consultar. Por vencimiento, salvo otro orden.',
    permiso: 'compras:gestionar',
    query: compromisoPagoPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de compromisos.',
      esquema: respuestaPagina(compromisoPagoFilaDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un compromiso de pago',
    descripcion: 'Con su factura de origen, su interés por mora a la fecha y su historial.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Compromiso con su factura.',
      esquema: respuestaDatos(compromisoPagoDetalleDto),
    },
  },
  {
    metodo: 'post',
    ruta: '/:id/reclamo',
    resumen: 'Abrir un reclamo sobre un compromiso',
    descripcion:
      'Solo sobre un compromiso PENDIENTE, con su motivo (RNS-CPG-06). Mientras está EN_RECLAMO no se paga; la mora sigue ' +
      'corriendo.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    body: reclamoAltaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Compromiso en reclamo.',
      esquema: respuestaDatos(compromisoPagoDetalleDto),
    },
    errores: [ERRORES.NO_RECLAMABLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/reclamo/resolver',
    resumen: 'Resolver el reclamo de un compromiso',
    descripcion: 'El compromiso vuelve a PENDIENTE. El motivo del reclamo queda en el historial.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Compromiso pendiente de pago.',
      esquema: respuestaDatos(compromisoPagoDetalleDto),
    },
    errores: [ERRORES.SIN_RECLAMO],
  },
];
