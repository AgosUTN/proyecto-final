import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { ERRORES as ERRORES_FISCALES } from '../datos-fiscales/datos-fiscales.errors';
import { ERRORES as ERRORES_PAGOS } from '../pagos/pagos.errors';
import { controller } from './ventas.controller';
import {
  cuentaCorrienteDto,
  descuentoVigenteDto,
  vendedorDto,
  cuotaCobradaDto,
  ventaDetalleDto,
  ventaFilaDto,
} from './ventas.dto';
import { ERROR_DE_EDICION } from './ventas-edicion.reglas';
import { ERRORES } from './ventas.errors';
import {
  cambioMedioPagoSchema,
  cobroCuotaSchema,
  cuotaParamsSchema,
  descuentoVigenteQuerySchema,
  vendedorPaginaSchema,
  ventaAltaSchema,
  ventaEdicionSchema,
  ventaMayoristaAltaSchema,
  ventaPaginaSchema,
} from './ventas.schemas';

export const ventasRouter = Router();

ventasRouter.get('/', requirePermission('ventas:leer'), validar({ query: ventaPaginaSchema }), controller.listar);
// Antes de «/:id», para que «vendedores» no se tome como el identificador de una venta
ventasRouter.get(
  '/vendedores',
  requirePermission('ventas:leer'),
  validar({ query: vendedorPaginaSchema }),
  controller.vendedores,
);
ventasRouter.get(
  '/descuento-vigente',
  requirePermission('ventas:registrar', 'ventas:editar'),
  validar({ query: descuentoVigenteQuerySchema }),
  controller.descuentoVigente,
);
// Quien registra una venta consulta su resultado, aunque no tenga acceso al historial
ventasRouter.get(
  '/:id',
  requirePermission('ventas:leer', 'ventas:registrar', 'ventas:editar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
ventasRouter.post('/', requirePermission('ventas:registrar'), validar({ body: ventaAltaSchema }), controller.crear);
ventasRouter.put(
  '/:id',
  requirePermission('ventas:editar'),
  validar({ params: idParamsSchema, body: ventaEdicionSchema }),
  controller.editar,
);
ventasRouter.post(
  '/:id/confirmar-cobro',
  requirePermission('ventas:registrar'),
  validar({ params: idParamsSchema }),
  controller.confirmarCobro,
);
ventasRouter.post(
  '/:id/cancelar-cobro',
  requirePermission('ventas:registrar'),
  validar({ params: idParamsSchema }),
  controller.cancelarCobro,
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

// Ventas a clientes mayoristas (CUU7.2 a 7.5): las registra y las cobra quien administra a los mayoristas (RNS-VENTA-09)
ventasRouter.post(
  '/mayoristas',
  requirePermission('mayoristas:administrar'),
  validar({ body: ventaMayoristaAltaSchema }),
  controller.crearMayorista,
);
ventasRouter.get(
  '/mayoristas/:id/cuenta-corriente',
  requirePermission('mayoristas:administrar'),
  validar({ params: idParamsSchema }),
  controller.cuentaCorriente,
);
ventasRouter.post(
  '/:id/cuotas/:cuotaId/cobrar',
  requirePermission('mayoristas:administrar'),
  validar({ params: cuotaParamsSchema, body: cobroCuotaSchema }),
  controller.cobrarCuota,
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
    ruta: '/vendedores',
    resumen: 'Listar los vendedores',
    descripcion:
      'Usuarios que registraron al menos una venta, activos o no: las opciones del filtro por vendedor del historial. ' +
      'Búsqueda (`q`) por nombre de usuario.',
    permiso: 'ventas:leer',
    query: vendedorPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de vendedores.', esquema: respuestaPagina(vendedorDto) },
  },
  {
    metodo: 'get',
    ruta: '/descuento-vigente',
    resumen: 'Consultar el descuento vigente de una línea',
    descripcion:
      'Promoción que rige para una variante y una cantidad: la que aplica la venta si la línea no indica otro ' +
      'descuento. Sin `precioUnitario`, se considera el precio vigente del producto. Responde `descuento: null` si ' +
      'ninguna promoción alcanza a la línea.',
    permiso: ['ventas:registrar', 'ventas:editar'],
    query: descuentoVigenteQuerySchema,
    respuesta: {
      status: 200,
      descripcion: 'Descuento vigente de la línea.',
      esquema: respuestaDatos(descuentoVigenteDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener una venta',
    descripcion: 'Venta con sus líneas y sus cuotas. También la consulta quien registra ventas (`ventas:registrar`).',
    permiso: ['ventas:leer', 'ventas:registrar', 'ventas:editar'],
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
      'entregada. Con un medio con procesamiento, queda pendiente con el cobro en proceso (`cobroEnProceso`), cuyo ' +
      'código QR y vencimiento informa `cobro`, hasta ' +
      'confirmarlo. Sin `estadoFacturacion`, el sistema lo propone: pendiente de facturación si el total supera el ' +
      'importe máximo del ticket o si se informa el CUIT del receptor.',
    permiso: 'ventas:registrar',
    body: ventaAltaSchema,
    respuesta: { status: 201, descripcion: 'Venta registrada.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [
      ERRORES_FISCALES.INCOMPLETOS,
      ERRORES.VARIANTE_INACTIVA,
      ERRORES.VARIANTE_SERVICIO,
      ERRORES.PRODUCTO_SIN_PRECIO,
      ERRORES.STOCK_INSUFICIENTE,
      ERRORES.TOTAL_INVALIDO,
      ERRORES.ENVIO_NO_CORRESPONDE,
      ERRORES.RECEPTOR_SIN_IDENTIFICAR,
      ERRORES_PAGOS.PROCESADOR_NO_DISPONIBLE,
    ],
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar una venta',
    descripcion:
      'Corrige una venta sin facturar: la pendiente, sin límite de tiempo; la cobrada, dentro de las 72 horas desde ' +
      'que se completó. Recibe el formulario completo, la `version` del detalle con el que se cargó y el motivo. ' +
      'Recalcula los importes, registra los movimientos de stock de la diferencia, corrige el ticket y audita los ' +
      'cambios. La cuota toma el nuevo total y conserva lo cobrado: `diferenciaDeCobro` informa lo que resta cobrar o ' +
      'devolver. La edición de una venta mayorista requiere además `mayoristas:administrar`.',
    permiso: 'ventas:editar',
    params: idParamsSchema,
    body: ventaEdicionSchema,
    respuesta: { status: 200, descripcion: 'Venta editada.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [
      ...Object.values(ERROR_DE_EDICION),
      ERRORES.MODIFICADA,
      ERRORES.EDICION_SIN_CAMBIOS,
      ERRORES_FISCALES.INCOMPLETOS,
      ERRORES.VARIANTE_INACTIVA,
      ERRORES.VARIANTE_SERVICIO,
      ERRORES.PRODUCTO_SIN_PRECIO,
      ERRORES.STOCK_INSUFICIENTE,
      ERRORES.TOTAL_INVALIDO,
      ERRORES.ENVIO_NO_CORRESPONDE,
      ERRORES.ENVIO_SIN_ENTREGA,
      ERRORES.RECEPTOR_SIN_IDENTIFICAR,
      ERRORES.MEDIO_DE_PAGO_FIJO,
      ERRORES.MEDIO_REQUIERE_COBRO,
      ERRORES.MEDIO_DE_PAGO_NO_ADMITIDO,
      ERRORES.CUOTAS_NO_COINCIDEN,
      ERRORES.CUOTA_MENOR_A_LO_COBRADO,
      ERRORES.VENCIMIENTO_INVALIDO,
      ERRORES.CLIENTE_SUSPENDIDO,
      ERRORES.LIMITE_DE_CREDITO_SUPERADO,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/confirmar-cobro',
    resumen: 'Confirmar el cobro de una venta pendiente',
    descripcion:
      'Consulta el resultado del cobro en el procesador de pagos. Aprobado, la venta se completa. Si sigue en ' +
      'proceso, la venta se devuelve sin cambios. Rechazado, responde `VENTA_COBRO_RECHAZADO` y la venta queda ' +
      'pendiente y sin cobro, a la espera de otro medio de pago (CUU1.2, camino 2.a). Un cobro vencido cuenta como ' +
      'rechazado.',
    permiso: 'ventas:registrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Venta con el resultado del cobro.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [
      ERRORES.ESTADO_INVALIDO,
      ERRORES.GESTIONADA_EN_LA_TIENDA,
      ERRORES.SIN_COBRO_EN_PROCESO,
      ERRORES.COBRO_RECHAZADO,
      ERRORES.STOCK_INSUFICIENTE,
      ERRORES_PAGOS.PROCESADOR_NO_DISPONIBLE,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/cancelar-cobro',
    resumen: 'Cancelar el cobro en proceso de una venta pendiente',
    descripcion:
      'Cancela el cobro en el procesador de pagos. La venta queda pendiente y sin cobro, a la espera de otro medio de ' +
      'pago o de su cancelación. Si el comprador ya pagó, responde `VENTA_COBRO_APROBADO` y el cobro se confirma con ' +
      '`confirmar-cobro`.',
    permiso: 'ventas:registrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Venta pendiente, sin cobro.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [
      ERRORES.ESTADO_INVALIDO,
      ERRORES.GESTIONADA_EN_LA_TIENDA,
      ERRORES.SIN_COBRO_EN_PROCESO,
      ERRORES.COBRO_APROBADO,
      ERRORES.COBRO_EN_PROCESO,
      ERRORES_PAGOS.PROCESADOR_NO_DISPONIBLE,
    ],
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
    errores: [
      ERRORES.ESTADO_INVALIDO,
      ERRORES.GESTIONADA_EN_LA_TIENDA,
      ERRORES.COBRO_EN_PROCESO,
      ERRORES.STOCK_INSUFICIENTE,
      ERRORES_PAGOS.PROCESADOR_NO_DISPONIBLE,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/cancelar',
    resumen: 'Cancelar una venta',
    descripcion:
      'Cancela una venta pendiente, completada o, si no tiene pedido, entregada (RNS-VENTA-05 y RNS-VENTA-16). Si ya ' +
      'estaba cobrada, reversa sus movimientos de stock (RNS-VMO-04), emite la nota de crédito de su comprobante y ' +
      'reintegra el cobro hecho por el procesador de pagos. Un cobro en proceso se cancela antes. La venta pendiente también la cancela quien registra ' +
      'ventas; la ya cobrada exige `ventas:cancelar`.',
    permiso: ['ventas:cancelar', 'ventas:registrar'],
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Venta cancelada.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [
      ERRORES.NO_CANCELABLE,
      ERRORES.GESTIONADA_EN_LA_TIENDA,
      ERRORES.PEDIDO_ENTREGADO,
      ERRORES.COBRO_EN_PROCESO,
      ERRORES.REINTEGRO_RECHAZADO,
      ERRORES_PAGOS.PROCESADOR_NO_DISPONIBLE,
    ],
  },
  {
    metodo: 'post',
    ruta: '/mayoristas',
    resumen: 'Registrar una venta a un cliente mayorista',
    descripcion:
      'Venta del canal VENTA_MANUAL_MAYORISTA (CUU7.4). Cada línea admite un precio específico (RNS-VENTA-09) y el ' +
      'envío lo define quien la registra (RNS-VENTA-15). El cliente debe estar activo, tener informada su condición ' +
      'frente al IVA y no tener cuotas vencidas sin pagar (RNS-CLI-05). Las cuotas son las pactadas (RNS-CUO-08) y su ' +
      'suma es el total de la venta (RNS-CUO-02); sin indicarlas, la venta lleva una sola cuota con el plazo de pago ' +
      'del cliente, que se cobra en el acto si ese plazo es cero. Lo que queda a crédito no supera el crédito ' +
      'disponible del cliente, salvo con `autorizaExcesoCredito` (RNS-CLI-03). La venta se completa al registrarla: ' +
      'descuenta el stock y queda pendiente de facturación, con el cliente como receptor.',
    permiso: 'mayoristas:administrar',
    body: ventaMayoristaAltaSchema,
    respuesta: { status: 201, descripcion: 'Venta registrada.', esquema: respuestaDatos(ventaDetalleDto) },
    errores: [
      ERRORES_FISCALES.INCOMPLETOS,
      ERRORES.CLIENTE_NO_DISPONIBLE,
      ERRORES.CLIENTE_SIN_CONDICION_IVA,
      ERRORES.CLIENTE_SUSPENDIDO,
      ERRORES.MEDIO_DE_PAGO_NO_ADMITIDO,
      ERRORES.VARIANTE_INACTIVA,
      ERRORES.VARIANTE_SERVICIO,
      ERRORES.PRODUCTO_SIN_PRECIO,
      ERRORES.STOCK_INSUFICIENTE,
      ERRORES.TOTAL_INVALIDO,
      ERRORES.CUOTAS_NO_COINCIDEN,
      ERRORES.VENCIMIENTO_INVALIDO,
      ERRORES.LIMITE_DE_CREDITO_SUPERADO,
    ],
  },
  {
    metodo: 'get',
    ruta: '/mayoristas/:id/cuenta-corriente',
    resumen: 'Consultar la cuenta corriente de un cliente mayorista',
    descripcion:
      'Límite de crédito, deuda (RNS-CLI-07), crédito disponible, suspensión por mora (RNS-CLI-05) y cuotas impagas ' +
      'del cliente indicado en `:id`, de la que vence primero a la que vence última. Todo se calcula al consultarlo. ' +
      'Sus compras se listan con `GET /api/ventas?clienteMayoristaId=`.',
    permiso: 'mayoristas:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Cuenta corriente del cliente.', esquema: respuestaDatos(cuentaCorrienteDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/cuotas/:cuotaId/cobrar',
    resumen: 'Registrar el cobro de una cuota',
    descripcion:
      'Cobro de una cuota de una venta mayorista (CUU7.5). Un monto menor que el saldo de la cuota se registra como ' +
      'cobro parcial: la cuota sigue impaga y la respuesta informa su saldo. Al completar su importe, la cuota queda ' +
      'pagada con la fecha del cobro (RNS-CUO-04). Cada cobro emite su recibo.',
    permiso: 'mayoristas:administrar',
    params: cuotaParamsSchema,
    body: cobroCuotaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Venta con la cuota actualizada y el recibo del cobro.',
      esquema: respuestaDatos(cuotaCobradaDto),
    },
    errores: [ERRORES.CUOTA_NO_COBRABLE, ERRORES.CUOTA_PAGADA, ERRORES.COBRO_SUPERA_SALDO],
  },
];
