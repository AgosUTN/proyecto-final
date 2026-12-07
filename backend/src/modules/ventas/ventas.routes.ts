import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { ERRORES as ERRORES_FISCALES } from '../datos-fiscales/datos-fiscales.errors';
import { controller } from './ventas.controller';
import { ventaDetalleDto, ventaFilaDto } from './ventas.dto';
import { ERRORES } from './ventas.errors';
import { cambioMedioPagoSchema, ventaAltaSchema, ventaPaginaSchema } from './ventas.schemas';

export const ventasRouter = Router();

ventasRouter.get('/', requirePermission('ventas:leer'), validar({ query: ventaPaginaSchema }), controller.listar);
// Quien registra una venta consulta su resultado, aunque no tenga acceso al historial
ventasRouter.get(
  '/:id',
  requirePermission('ventas:leer', 'ventas:registrar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
ventasRouter.post('/', requirePermission('ventas:registrar'), validar({ body: ventaAltaSchema }), controller.crear);
ventasRouter.post(
  '/:id/confirmar-cobro',
  requirePermission('ventas:registrar'),
  validar({ params: idParamsSchema }),
  controller.confirmarCobro,
);
ventasRouter.post(
  '/:id/cambiar-medio-de-pago',
  requirePermission('ventas:registrar'),
  validar({ params: idParamsSchema, body: cambioMedioPagoSchema }),
  controller.cambiarMedioPago,
);

// La venta pendiente también la cancela quien la registró; la ya cobrada exige `ventas:cancelar` (lo controla el servicio)
ventasRouter.post(
  '/:id/cancelar',
  requirePermission('ventas:cancelar', 'ventas:registrar'),
  validar({ params: idParamsSchema }),
  controller.cancelar,
);

export const ventasOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar las ventas',
    descripcion:
      'De la más reciente a la más antigua salvo otra dirección. Filtros por estado, estado de facturación, canal, ' +
      'medio de pago, vendedor, cliente mayorista y rango de fechas (`desde` inclusive, `hasta` exclusivo, ISO 8601 ' +
      'con zona horaria). Búsqueda (`q`) por número de venta, razón social o CUIT del receptor y razón social del ' +
      'cliente mayorista.',
    permiso: 'ventas:leer',
    query: ventaPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de ventas.', esquema: respuestaPagina(ventaFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener una venta',
    descripcion: 'Venta con sus líneas y sus cuotas. También la consulta quien registra ventas (`ventas:registrar`).',
    permiso: ['ventas:leer', 'ventas:registrar'],
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle de la venta.', esquema: respuestaDatos(ventaDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Registrar una venta',
    descripcion:
      'Venta de mostrador o de redes sociales (CUU1.1 a 1.3, CUU12.1). El precio de cada línea es el vigente del ' +
      'producto, salvo que se indique un precio puntual; los precios, subtotales y totales quedan congelados ' +
      '(RNS-VENTA-07/10/11). Con un medio de pago sin procesamiento, la venta se completa en el acto: descuenta el ' +
      'stock (RNS-VMO-01/03), registra el pago de su cuota (RNS-CUO-06) y, si el canal no requiere envío, queda ' +
      'entregada. Con un medio con procesamiento, queda pendiente con el cobro en proceso (`cobroEnProceso`) hasta ' +
      'confirmarlo. Sin `estadoFacturacion`, el sistema lo propone: pendiente de facturación si el total supera el ' +
      'importe máximo del ticket o si se informa el CUIT del receptor.',
    permiso: 'ventas:registrar',
    body: ventaAltaSchema,
    respuesta: { status: 201, descripcion: 'Venta registrada.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [
      ERRORES_FISCALES.INCOMPLETOS,
      ERRORES.VARIANTE_INACTIVA,
      ERRORES.PRODUCTO_SIN_PRECIO,
      ERRORES.STOCK_INSUFICIENTE,
      ERRORES.TOTAL_INVALIDO,
      ERRORES.ENVIO_NO_CORRESPONDE,
      ERRORES.RECEPTOR_SIN_IDENTIFICAR,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/confirmar-cobro',
    resumen: 'Confirmar el cobro de una venta pendiente',
    descripcion:
      'Consulta el resultado del cobro en el procesador de pagos. Aprobado, la venta se completa. Si sigue en ' +
      'proceso, la venta se devuelve sin cambios. Rechazado, responde `VENTA_COBRO_RECHAZADO` y la venta queda ' +
      'pendiente y sin cobro, a la espera de otro medio de pago (CUU1.2, camino 2.a).',
    permiso: 'ventas:registrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Venta con el resultado del cobro.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [ERRORES.ESTADO_INVALIDO, ERRORES.SIN_COBRO_EN_PROCESO, ERRORES.COBRO_RECHAZADO, ERRORES.STOCK_INSUFICIENTE],
  },
  {
    metodo: 'post',
    ruta: '/:id/cambiar-medio-de-pago',
    resumen: 'Cambiar el medio de pago de una venta pendiente',
    descripcion:
      'Reemplaza el medio de pago de una venta pendiente sin cobro en proceso (RNS-VENTA-03) y la cobra con el nuevo ' +
      'medio: sin procesamiento, la venta se completa; con procesamiento, se inicia un cobro nuevo.',
    permiso: 'ventas:registrar',
    params: idParamsSchema,
    body: cambioMedioPagoSchema,
    respuesta: { status: 200, descripcion: 'Venta con su medio de pago nuevo.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [ERRORES.ESTADO_INVALIDO, ERRORES.COBRO_EN_PROCESO, ERRORES.STOCK_INSUFICIENTE],
  },
  {
    metodo: 'post',
    ruta: '/:id/cancelar',
    resumen: 'Cancelar una venta',
    descripcion:
      'Cancela una venta pendiente, completada o, si no tiene pedido, entregada (RNS-VENTA-05 y RNS-VENTA-16). Si ya ' +
      'estaba cobrada, reversa sus movimientos de stock (RNS-VMO-04), emite la nota de crédito de su comprobante y ' +
      'reintegra el cobro hecho por el procesador de pagos. La venta pendiente también la cancela quien registra ' +
      'ventas; la ya cobrada exige `ventas:cancelar`.',
    permiso: ['ventas:cancelar', 'ventas:registrar'],
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Venta cancelada.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [ERRORES.NO_CANCELABLE, ERRORES.PEDIDO_ENTREGADO, ERRORES.COBRO_EN_PROCESO, ERRORES.REINTEGRO_RECHAZADO],
  },
];
