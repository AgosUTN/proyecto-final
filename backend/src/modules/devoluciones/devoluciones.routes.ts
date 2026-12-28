import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { ERRORES as ERRORES_PAGOS } from '../pagos/pagos.errors';
import { controller } from './devoluciones.controller';
import { devolucionDetalleDto, devolucionFilaDto, ventaDevolvibleDto, ventaParaDevolverDto } from './devoluciones.dto';
import { ERRORES } from './devoluciones.errors';
import {
  devolucionPaginaSchema,
  evaluacionSchema,
  recepcionSchema,
  rechazoRecepcionSchema,
  reintegroSchema,
  solicitudSchema,
  ventaDevolviblePaginaSchema,
  ventaParamsSchema,
} from './devoluciones.schemas';

export const devolucionesRouter = Router();

const PERMISOS = ['devoluciones:registrar', 'devoluciones:verificar', 'devoluciones:evaluar'] as const;
const consultar = requirePermission(...PERMISOS);
const registrar = requirePermission('devoluciones:registrar');
const evaluar = requirePermission('devoluciones:evaluar');
const verificar = requirePermission('devoluciones:verificar');
const conId = validar({ params: idParamsSchema });
const conIdYCuerpo = (body: Parameters<typeof validar>[0]['body']) => validar({ params: idParamsSchema, body });

devolucionesRouter.get('/', consultar, validar({ query: devolucionPaginaSchema }), controller.listar);
devolucionesRouter.get('/ventas', registrar, validar({ query: ventaDevolviblePaginaSchema }), controller.ventas);
devolucionesRouter.get('/ventas/:ventaId', registrar, validar({ params: ventaParamsSchema }), controller.venta);
devolucionesRouter.get('/:id', consultar, conId, controller.obtener);
devolucionesRouter.post('/', registrar, validar({ body: solicitudSchema }), controller.solicitar);
devolucionesRouter.post('/:id/evaluar', evaluar, conIdYCuerpo(evaluacionSchema), controller.evaluar);
devolucionesRouter.post('/:id/recibir', verificar, conIdYCuerpo(recepcionSchema), controller.recibir);
devolucionesRouter.post(
  '/:id/rechazar-recepcion',
  evaluar,
  conIdYCuerpo(rechazoRecepcionSchema),
  controller.rechazarEnRecepcion,
);
devolucionesRouter.post('/:id/procesar', registrar, conIdYCuerpo(reintegroSchema), controller.procesar);
devolucionesRouter.post('/:id/reintegrar', registrar, conIdYCuerpo(reintegroSchema), controller.reintegrar);
devolucionesRouter.post('/:id/nota-credito', registrar, conId, controller.emitirNota);

const detalle = (descripcion: string) => ({ status: 200, descripcion, esquema: respuestaDatos(devolucionDetalleDto) });
const PERMISO_CONSULTA: ['devoluciones:registrar', 'devoluciones:verificar', 'devoluciones:evaluar'] = [...PERMISOS];

export const devolucionesOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar las devoluciones',
    descripcion:
      'Búsqueda por número de devolución (`D-12`), número de venta (`V-412`), SKU o nombre del producto (`q`). ' +
      'Filtros por estado, motivo y venta. Por defecto, de la más reciente a la más antigua.',
    permiso: PERMISO_CONSULTA,
    query: devolucionPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de devoluciones.', esquema: respuestaPagina(devolucionFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/ventas',
    resumen: 'Listar las ventas que admiten una devolución',
    descripcion:
      'Ventas ENTREGADA o DEVOLUCION_PARCIAL (RNS-DEV-11). Búsqueda por número de venta, cliente mayorista, receptor ' +
      'de la factura o destinatario (`q`).',
    permiso: 'devoluciones:registrar',
    query: ventaDevolviblePaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de ventas.', esquema: respuestaPagina(ventaDevolvibleDto) },
  },
  {
    metodo: 'get',
    ruta: '/ventas/:ventaId',
    resumen: 'Obtener una venta para solicitar una devolución',
    descripcion:
      'Líneas de la venta con la cantidad ya solicitada en devoluciones no rechazadas y la que queda por devolver, ' +
      'el día de la entrega y el plazo de la política de devolución.',
    permiso: 'devoluciones:registrar',
    params: ventaParamsSchema,
    respuesta: { status: 200, descripcion: 'Venta con sus líneas.', esquema: respuestaDatos(ventaParaDevolverDto) },
    errores: [ERRORES.VENTA_NO_ENTREGADA],
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener una devolución',
    descripcion: 'Venta, variante, importes, evaluación, recepción, reintegro y nota de crédito.',
    permiso: PERMISO_CONSULTA,
    params: idParamsSchema,
    respuesta: detalle('Detalle de la devolución.'),
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Solicitar una devolución',
    descripcion:
      'CUU10.1: una devolución por línea, en estado PENDIENTE_APROBACION. La venta debe estar ENTREGADA o con ' +
      'devolución parcial (RNS-DEV-11) y la cantidad no supera la vendida menos la ya solicitada (RNS-DEV-03). Fuera del ' +
      'plazo de la política solo se admiten los motivos imputables al negocio (RNS-DEV-07). El importe a reintegrar ' +
      'es lo pagado por las unidades devueltas, con su descuento e IVA (RNS-DEV-05).',
    permiso: 'devoluciones:registrar',
    body: solicitudSchema,
    respuesta: {
      status: 201,
      descripcion: 'Devoluciones creadas.',
      esquema: respuestaDatos(devolucionFilaDto.array()),
    },
    errores: [ERRORES.VENTA_NO_ENTREGADA, ERRORES.LINEA_AJENA, ERRORES.CANTIDAD_EXCEDIDA, ERRORES.FUERA_DE_PLAZO],
  },
  {
    metodo: 'post',
    ruta: '/:id/evaluar',
    resumen: 'Evaluar una devolución',
    descripcion:
      'CUU10.4: PENDIENTE_APROBACION → APROBADA o RECHAZADA, con quien evalúa (RNS-EVAL-04). El rechazo exige ' +
      'observaciones (RNS-EVAL-03). El envío se reembolsa si el motivo es imputable al negocio, salvo que la ' +
      'evaluación indique otra cosa (RNS-DEV-09), y una sola vez por venta.',
    permiso: 'devoluciones:evaluar',
    params: idParamsSchema,
    body: evaluacionSchema,
    respuesta: detalle('Devolución evaluada.'),
    errores: [ERRORES.NO_EVALUABLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/recibir',
    resumen: 'Registrar la recepción de una devolución',
    descripcion:
      'CUU10.2: APROBADA → RECIBIDA. La mercadería ingresa al stock con un movimiento DEVOLUCION (RNS-VMO-02); si no ' +
      'es apta para reingresar, sale con un movimiento PERDIDA con las observaciones.',
    permiso: 'devoluciones:verificar',
    params: idParamsSchema,
    body: recepcionSchema,
    respuesta: detalle('Devolución recibida.'),
    errores: [ERRORES.NO_RECIBIBLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/rechazar-recepcion',
    resumen: 'Rechazar una devolución en la recepción',
    descripcion:
      'APROBADA → RECHAZADA_EN_RECEPCION, cuando la mercadería recibida no corresponde a lo aprobado. No hay ' +
      'movimiento de stock ni reintegro.',
    permiso: 'devoluciones:evaluar',
    params: idParamsSchema,
    body: rechazoRecepcionSchema,
    respuesta: detalle('Devolución rechazada en la recepción.'),
    errores: [ERRORES.NO_RECIBIBLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/procesar',
    resumen: 'Procesar el reintegro de una devolución',
    descripcion:
      'CUU10.3: RECIBIDA → PROCESADA. La venta no puede estar pendiente de facturación. El importe cancela primero ' +
      'las cuotas pendientes de la venta, desde la última, y el resto se reintegra con el método elegido; con ' +
      'REINTEGRO_PROCESADOR, a través del procesador de pagos, después de confirmar la nota: si el procesador no lo ' +
      'concreta, la devolución queda PROCESADA con el reintegro pendiente. Una compra de la tienda online solo admite ' +
      'TIENDA_ONLINE. Emite la nota de crédito por el total (RNS-VMO-02) y marca la línea y la venta con devolución ' +
      'parcial o total.',
    permiso: 'devoluciones:registrar',
    params: idParamsSchema,
    body: reintegroSchema,
    respuesta: detalle('Devolución procesada.'),
    errores: [ERRORES.NO_PROCESABLE, ERRORES.VENTA_PENDIENTE_FACTURACION, ERRORES.METODO_NO_DISPONIBLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/reintegrar',
    resumen: 'Resolver el reintegro pendiente de una devolución',
    descripcion:
      'Con la devolución PROCESADA y su reintegro pendiente, lo solicita de nuevo al procesador de pagos o registra ' +
      'que se hizo por otro método, con su referencia.',
    permiso: 'devoluciones:registrar',
    params: idParamsSchema,
    body: reintegroSchema,
    respuesta: detalle('Reintegro registrado.'),
    errores: [
      ERRORES.SIN_REINTEGRO_PENDIENTE,
      ERRORES.METODO_NO_DISPONIBLE,
      ERRORES.REINTEGRO_RECHAZADO,
      ERRORES_PAGOS.PROCESADOR_NO_DISPONIBLE,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/nota-credito',
    resumen: 'Emitir nuevamente la nota de crédito de una devolución',
    descripcion: 'Para una devolución procesada cuya nota de crédito pendiente de autorización se anuló.',
    permiso: 'devoluciones:registrar',
    params: idParamsSchema,
    respuesta: detalle('Nota de crédito emitida.'),
    errores: [ERRORES.SIN_NOTA_PENDIENTE],
  },
];
