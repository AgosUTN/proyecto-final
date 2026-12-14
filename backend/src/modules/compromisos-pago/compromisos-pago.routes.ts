import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './compromisos-pago.controller';
import {
  compromisoPagoDetalleDto,
  compromisoPagoFilaDto,
  contadorVencimientosDto,
  moraCompromisoDto,
  vencimientosDto,
} from './compromisos-pago.dto';
import { ERRORES } from './compromisos-pago.errors';
import {
  compromisoPagoPaginaSchema,
  contadorQuerySchema,
  moraQuerySchema,
  pagoAltaSchema,
  reclamoAltaSchema,
  vencimientosQuerySchema,
} from './compromisos-pago.schemas';

export const compromisosPagoRouter = Router();

compromisosPagoRouter.get(
  '/',
  requirePermission('compras:gestionar'),
  validar({ query: compromisoPagoPaginaSchema }),
  controller.listar,
);
// Antes de `/:id`, para que no se interpreten como un id
compromisosPagoRouter.get(
  '/vencimientos',
  requirePermission('compras:gestionar'),
  validar({ query: vencimientosQuerySchema }),
  controller.vencimientos,
);
compromisosPagoRouter.get(
  '/vencimientos/contador',
  requirePermission('compras:gestionar'),
  validar({ query: contadorQuerySchema }),
  controller.contarVencimientos,
);
compromisosPagoRouter.get(
  '/:id',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
compromisosPagoRouter.get(
  '/:id/mora',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema, query: moraQuerySchema }),
  controller.mora,
);
compromisosPagoRouter.post(
  '/:id/pago',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema, body: pagoAltaSchema }),
  controller.pagar,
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
    ruta: '/vencimientos',
    resumen: 'Consultar la agenda de vencimientos',
    descripcion:
      'Compromisos vencidos y por vencer (CUU6.2), agrupados por día de vencimiento con el total de cada día. Los días de ' +
      'anticipación se configuran en `PUT /api/configuracion-vencimientos`. Incluye los que están en reclamo.',
    permiso: 'compras:gestionar',
    query: vencimientosQuerySchema,
    respuesta: {
      status: 200,
      descripcion: 'Vencimientos por día.',
      esquema: respuestaDatos(vencimientosDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/vencimientos/contador',
    resumen: 'Contar los compromisos vencidos y por vencer',
    descripcion: 'Cantidades para el aviso de la aplicación, sin los compromisos.',
    permiso: 'compras:gestionar',
    query: contadorQuerySchema,
    respuesta: {
      status: 200,
      descripcion: 'Cantidad de vencidos y por vencer.',
      esquema: respuestaDatos(contadorVencimientosDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un compromiso de pago',
    descripcion: 'Con su factura de origen, su interés por mora a la fecha, su pago, su historial y lo que necesita el formulario del ' +
      'pago: los métodos que acepta el proveedor y su saldo a favor.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Compromiso con su factura.',
      esquema: respuestaDatos(compromisoPagoDetalleDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id/mora',
    resumen: 'Calcular la mora de un compromiso a una fecha',
    descripcion:
      'Interés por mora y total si se paga ese día (`fecha`, por defecto el de hoy). No guarda nada: lo usa el formulario ' +
      'del pago.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    query: moraQuerySchema,
    respuesta: {
      status: 200,
      descripcion: 'Interés y total a esa fecha.',
      esquema: respuestaDatos(moraCompromisoDto),
    },
    errores: [ERRORES.YA_PAGADO, ERRORES.FECHA_FUTURA, ERRORES.FECHA_ANTERIOR],
  },
  {
    metodo: 'post',
    ruta: '/:id/pago',
    resumen: 'Registrar el pago de un compromiso',
    descripcion:
      'Paga un compromiso PENDIENTE por su total más el interés por mora hasta `fechaPago`. `montoSaldoAFavor` descuenta ' +
      'el saldo a favor del proveedor y el resto se paga con dinero: entonces son obligatorios el método, uno de los que ' +
      'acepta el proveedor, y el número de comprobante y, en una transferencia, la cuenta bancaria. Si todo se cubre con ' +
      'saldo a favor, esos datos no se guardan. Un pago no se edita ni se anula.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    body: pagoAltaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Compromiso pagado.',
      esquema: respuestaDatos(compromisoPagoDetalleDto),
    },
    errores: [
      ERRORES.YA_PAGADO,
      ERRORES.EN_RECLAMO,
      ERRORES.FECHA_FUTURA,
      ERRORES.FECHA_ANTERIOR,
      ERRORES.SALDO_EXCEDIDO,
      ERRORES.SALDO_INSUFICIENTE,
      ERRORES.METODO_NO_ACEPTADO,
    ],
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
