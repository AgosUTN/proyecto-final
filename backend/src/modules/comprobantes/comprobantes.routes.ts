import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { bajaDto, respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { ERRORES as ERRORES_FISCALES } from '../datos-fiscales/datos-fiscales.errors';
import { controller } from './comprobantes.controller';
import { acreditacionDto, comprobanteFilaDto, facturacionLoteDto } from './comprobantes.dto';
import { ERRORES } from './comprobantes.errors';
import {
  archivoConsultaSchema,
  comprobantePaginaSchema,
  facturaAltaSchema,
  facturaLoteSchema,
  notaCancelacionSchema,
  notaCreditoAltaSchema,
  reintegroSchema,
  ventaParamsSchema,
} from './comprobantes.schemas';

export const comprobantesRouter = Router();

comprobantesRouter.get(
  '/',
  requirePermission('ventas:leer'),
  validar({ query: comprobantePaginaSchema }),
  controller.listar,
);
comprobantesRouter.post(
  '/facturar',
  requirePermission('ventas:registrar'),
  validar({ body: facturaAltaSchema }),
  controller.facturar,
);
comprobantesRouter.post(
  '/facturar-lote',
  requirePermission('ventas:registrar'),
  validar({ body: facturaLoteSchema }),
  controller.facturarLote,
);
comprobantesRouter.post(
  '/:id/autorizar',
  requirePermission('ventas:registrar'),
  validar({ params: idParamsSchema }),
  controller.autorizar,
);
comprobantesRouter.post(
  '/nota-cancelacion',
  requirePermission('ventas:cancelar'),
  validar({ body: notaCancelacionSchema }),
  controller.emitirNotaDeCancelacion,
);
comprobantesRouter.get(
  '/nota-credito/venta/:ventaId',
  requirePermission('ventas:cancelar'),
  validar({ params: ventaParamsSchema }),
  controller.acreditacion,
);
comprobantesRouter.post(
  '/nota-credito',
  requirePermission('ventas:cancelar'),
  validar({ body: notaCreditoAltaSchema }),
  controller.emitirNotaDeCredito,
);
comprobantesRouter.post(
  '/:id/reintegrar',
  requirePermission('ventas:cancelar'),
  validar({ params: idParamsSchema, body: reintegroSchema }),
  controller.reintegrar,
);
comprobantesRouter.delete(
  '/:id',
  requirePermission('ventas:cancelar'),
  validar({ params: idParamsSchema }),
  controller.anular,
);
// Quien registra una venta descarga su ticket, aunque no tenga acceso al historial
comprobantesRouter.get(
  '/:id/archivo',
  requirePermission('ventas:leer', 'ventas:registrar'),
  validar({ params: idParamsSchema, query: archivoConsultaSchema }),
  controller.archivo,
);

export const comprobantesOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar los comprobantes',
    descripcion:
      'Tickets, facturas y notas de crédito, del más reciente al más antiguo salvo otra dirección. Filtros por tipo, ' +
      'letra, autorización, venta y rango de fechas de emisión (`desde` inclusive, `hasta` exclusivo, ISO 8601 con ' +
      'zona horaria). Búsqueda (`q`) por número de comprobante, número de venta, razón social o CUIT del receptor.',
    permiso: 'ventas:leer',
    query: comprobantePaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de comprobantes.', esquema: respuestaPagina(comprobanteFilaDto) },
  },
  {
    metodo: 'post',
    ruta: '/facturar',
    resumen: 'Emitir la factura de una venta',
    descripcion:
      'Factura una venta completada o entregada que todavía no tiene factura: en el acto, más adelante o a pedido del ' +
      'cliente. `receptor` reemplaza los datos del comprador que tiene la venta. La letra surge de la condición frente ' +
      'al IVA del negocio y la del receptor; los importes son los de la venta (RNS-CMP-04) y la numeración, ' +
      'correlativa por punto de venta, tipo y letra (RNS-CMP-07). La venta queda facturada. La autorización de ARCA ' +
      'se solicita en el acto: si ARCA no responde, la factura queda pendiente (`SIN_AUTORIZACION`); si la rechaza, ' +
      'no se emite, el error informa el motivo en `detalle` y la venta lo conserva en `motivoRechazoFactura` hasta que ' +
      'se factura.',
    permiso: 'ventas:registrar',
    body: facturaAltaSchema,
    respuesta: { status: 201, descripcion: 'Factura emitida.', esquema: respuestaDatos(comprobanteFilaDto) },
    errores: [
      ERRORES.VENTA_NO_FACTURABLE,
      ERRORES.VENTA_YA_FACTURADA,
      ERRORES.VENTA_CON_NOTAS,
      ERRORES.RECEPTOR_INCOMPLETO,
      ERRORES.RECEPTOR_SIN_IDENTIFICAR,
      ERRORES.AUTORIZACION_RECHAZADA,
      ERRORES_FISCALES.INCOMPLETOS,
    ],
  },
  {
    metodo: 'post',
    ruta: '/facturar-lote',
    resumen: 'Emitir las facturas de varias ventas',
    descripcion:
      'Factura cada venta con los datos del receptor que ya tiene, en el orden indicado. Las ventas que no pueden ' +
      'facturarse se informan en `rechazadas` con el código y el mensaje del motivo, y no impiden facturar las demás.',
    permiso: 'ventas:registrar',
    body: facturaLoteSchema,
    respuesta: { status: 200, descripcion: 'Resultado de la facturación.', esquema: respuestaDatos(facturacionLoteDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/autorizar',
    resumen: 'Solicitar la autorización de un comprobante pendiente',
    descripcion:
      'Solicita a ARCA la autorización de una factura o de una nota que quedó pendiente (`SIN_AUTORIZACION`). ARCA ' +
      'autoriza cada numeración en orden: antes se autorizan los comprobantes pendientes anteriores del mismo punto ' +
      'de venta, tipo y letra, y el comprobante original de una nota. Un comprobante que se autoriza un día posterior ' +
      'al de su emisión toma ese día como fecha de emisión. Si el comprobante ya está autorizado, se devuelve sin ' +
      'cambios. Un rechazo de ARCA queda en `motivoRechazoAutorizacion` del comprobante rechazado.',
    permiso: 'ventas:registrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Comprobante autorizado.', esquema: respuestaDatos(comprobanteFilaDto) },
    errores: [
      ERRORES.NO_REQUIERE_AUTORIZACION,
      ERRORES.AUTORIZACION_RECHAZADA,
      ERRORES.ARCA_NO_DISPONIBLE,
      ERRORES_FISCALES.INCOMPLETOS,
    ],
  },
  {
    metodo: 'post',
    ruta: '/nota-cancelacion',
    resumen: 'Emitir de nuevo la nota de crédito de una venta cancelada',
    descripcion:
      'Emite la nota de crédito por el saldo del comprobante original de una venta cancelada, después de anular la que ' +
      'se emitió al cancelarla. La autorización de ARCA se solicita en el acto, como en toda emisión: si ARCA no ' +
      'responde, la nota queda pendiente; si la rechaza, no se emite y el error informa el motivo en `detalle`.',
    permiso: 'ventas:cancelar',
    body: notaCancelacionSchema,
    respuesta: { status: 201, descripcion: 'Nota de crédito emitida.', esquema: respuestaDatos(comprobanteFilaDto) },
    errores: [
      ERRORES.VENTA_NO_CANCELADA,
      ERRORES.SIN_COMPROBANTE_ORIGINAL,
      ERRORES.SIN_SALDO,
      ERRORES.AUTORIZACION_RECHAZADA,
      ERRORES_FISCALES.INCOMPLETOS,
    ],
  },
  {
    metodo: 'get',
    ruta: '/nota-credito/venta/:ventaId',
    resumen: 'Consultar lo que resta acreditar de una venta',
    descripcion:
      'Productos con sus unidades devueltas, envío, saldo del comprobante, formas de reintegro y cuotas sin cobrar: los ' +
      'datos con los que se carga una nota de crédito parcial. `motivo` informa por qué la venta no la admite.',
    permiso: 'ventas:cancelar',
    params: ventaParamsSchema,
    respuesta: { status: 200, descripcion: 'Lo que resta acreditar.', esquema: respuestaDatos(acreditacionDto) },
  },
  {
    metodo: 'post',
    ruta: '/nota-credito',
    resumen: 'Emitir una nota de crédito parcial',
    descripcion:
      'Acredita los productos que devuelve el cliente y, si corresponde, el envío (`DEVOLUCION`), o un importe sin ' +
      'devolución de productos (`AJUSTE`), sobre la factura autorizada de la venta o, si se registró sin factura, sobre ' +
      'su ticket. Admite varias notas hasta el importe del comprobante. La devolución actualiza el estado de la venta y ' +
      'solo las unidades de `cantidadAlStock` vuelven al stock. En una venta mayorista descuenta primero las cuotas sin ' +
      'cobrar; el resto se devuelve al cliente en la forma indicada. Si ARCA no responde, la nota queda pendiente; si la ' +
      'rechaza, no se emite. El procesador de pagos reintegra después de la autorización: si no lo concreta, el ' +
      'reintegro queda pendiente.',
    permiso: 'ventas:cancelar',
    body: notaCreditoAltaSchema,
    respuesta: { status: 201, descripcion: 'Nota de crédito emitida.', esquema: respuestaDatos(comprobanteFilaDto) },
    errores: [
      ERRORES.NOTA_VENTA_NO_ADMITE,
      ERRORES.NOTA_SIN_FACTURA,
      ERRORES.NOTA_FACTURA_PENDIENTE,
      ERRORES.SIN_SALDO,
      ERRORES.NOTA_EXCEDE_ORIGINAL,
      ERRORES.NOTA_CANTIDAD_INVALIDA,
      ERRORES.NOTA_ENVIO_NO_CORRESPONDE,
      ERRORES.NOTA_SIN_IMPORTE,
      ERRORES.REINTEGRO_REQUERIDO,
      ERRORES.REINTEGRO_NO_ADMITIDO,
      ERRORES.REINTEGRO_SUPERA_COBRO,
      ERRORES.AUTORIZACION_RECHAZADA,
      ERRORES_FISCALES.INCOMPLETOS,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/reintegrar',
    resumen: 'Resolver el reintegro pendiente de una nota de crédito',
    descripcion:
      'Solicita de nuevo al procesador de pagos el reintegro que no concretó (`REINTEGRO_PROCESADOR`) o registra que el ' +
      'importe se devolvió por otra forma.',
    permiso: 'ventas:cancelar',
    params: idParamsSchema,
    body: reintegroSchema,
    respuesta: { status: 200, descripcion: 'Nota de crédito reintegrada.', esquema: respuestaDatos(comprobanteFilaDto) },
    errores: [
      ERRORES.SIN_REINTEGRO_PENDIENTE,
      ERRORES.REINTEGRO_RECHAZADO,
      ERRORES.REINTEGRO_NO_ADMITIDO,
      ERRORES.REINTEGRO_SUPERA_COBRO,
    ],
  },
  {
    metodo: 'delete',
    ruta: '/:id',
    resumen: 'Anular un comprobante pendiente de autorización',
    descripcion:
      'Anula una factura o una nota que ARCA no autorizó (`SIN_AUTORIZACION`). Antes consulta a ARCA su numeración: ' +
      'si ARCA autorizó ese mismo comprobante en una solicitud cuya respuesta se perdió, registra su CAE y responde ' +
      '`COMPROBANTE_YA_AUTORIZADO`. Como ARCA no lo registró, el comprobante se elimina con su archivo (baja ' +
      'física) y los pendientes posteriores del mismo punto de venta, tipo y letra toman el número anterior. La venta ' +
      'de una factura anulada vuelve a quedar pendiente de facturación; la de una nota anulada admite emitirla de nuevo. ' +
      'Al anular una nota parcial se deja sin efecto lo que acreditó: el stock, las cuotas y el estado de la venta.',
    permiso: 'ventas:cancelar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Comprobante anulado.', esquema: respuestaDatos(bajaDto) },
    errores: [
      ERRORES.NO_ANULABLE,
      ERRORES.CON_NOTAS,
      ERRORES.NOTA_REINTEGRADA,
      ERRORES.NOTA_SIN_STOCK,
      ERRORES.YA_AUTORIZADO,
      ERRORES.NUMERO_EN_CONFLICTO,
      ERRORES.CONSULTA_NO_DISPONIBLE,
      ERRORES_FISCALES.INCOMPLETOS,
    ],
  },
  {
    metodo: 'get',
    ruta: '/:id/archivo',
    resumen: 'Obtener el archivo de un comprobante',
    descripcion:
      'PDF del comprobante: el ticket, en tira de 80 mm; las facturas y las notas, en hoja A4. Con `formato=TIRA`, la ' +
      'factura se genera en tira de 80 mm, con su CAE y su código QR, para la impresora del mostrador. Se genera ' +
      'la primera vez que se pide y queda guardado; el de un comprobante pendiente se genera de nuevo cuando ARCA lo ' +
      'autoriza, con su CAE y su código QR. También lo descarga quien registra ventas (`ventas:registrar`).',
    permiso: ['ventas:leer', 'ventas:registrar'],
    params: idParamsSchema,
    query: archivoConsultaSchema,
    respuesta: { status: 200, descripcion: 'Archivo del comprobante.', binaria: ['application/pdf'] },
    errores: [ERRORES.ARCHIVO_NO_DISPONIBLE],
  },
];
