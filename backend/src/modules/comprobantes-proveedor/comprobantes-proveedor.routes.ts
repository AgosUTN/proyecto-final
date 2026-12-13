import express, { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { DOCUMENTO_TAMANIO_MAXIMO, TIPOS_DOCUMENTO } from '../archivos/documentos';
import { controller } from './comprobantes-proveedor.controller';
import {
  comprobanteProveedorDetalleDto,
  comprobanteProveedorFilaDto,
  ordenPorFacturarDto,
  propuestaFacturaDto,
  remitoPorFacturarDto,
} from './comprobantes-proveedor.dto';
import { ERRORES } from './comprobantes-proveedor.errors';
import {
  comprobanteProveedorPaginaSchema,
  facturaAltaSchema,
  notaCreditoAltaSchema,
  porFacturarPaginaSchema,
  propuestaQuerySchema,
} from './comprobantes-proveedor.schemas';

export const comprobantesProveedorRouter = Router();

/** El comprobante escaneado llega como cuerpo binario. El servicio valida el formato real por su contenido. */
const cuerpoDeArchivo = express.raw({ type: [...TIPOS_DOCUMENTO], limit: DOCUMENTO_TAMANIO_MAXIMO });

comprobantesProveedorRouter.get(
  '/',
  requirePermission('compras:gestionar'),
  validar({ query: comprobanteProveedorPaginaSchema }),
  controller.listar,
);
// Antes de `/:id`, para que no se interpreten como un id
comprobantesProveedorRouter.get(
  '/ordenes-por-facturar',
  requirePermission('compras:gestionar'),
  validar({ query: porFacturarPaginaSchema }),
  controller.ordenesPorFacturar,
);
comprobantesProveedorRouter.get(
  '/remitos-por-facturar',
  requirePermission('compras:gestionar'),
  validar({ query: porFacturarPaginaSchema }),
  controller.remitosPorFacturar,
);
comprobantesProveedorRouter.get(
  '/propuesta',
  requirePermission('compras:gestionar'),
  validar({ query: propuestaQuerySchema }),
  controller.propuesta,
);
comprobantesProveedorRouter.get(
  '/:id',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
comprobantesProveedorRouter.get(
  '/:id/archivo',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.archivo,
);
comprobantesProveedorRouter.post(
  '/',
  requirePermission('compras:gestionar'),
  validar({ body: facturaAltaSchema }),
  controller.crearFactura,
);
comprobantesProveedorRouter.post(
  '/notas-credito',
  requirePermission('compras:gestionar'),
  validar({ body: notaCreditoAltaSchema }),
  controller.crearNota,
);
comprobantesProveedorRouter.post(
  '/:id/anular',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.anular,
);
comprobantesProveedorRouter.post(
  '/:id/archivo',
  requirePermission('compras:gestionar'),
  cuerpoDeArchivo,
  validar({ params: idParamsSchema }),
  controller.adjuntarArchivo,
);

const ERRORES_FISCALES = [
  ERRORES.REPETIDO,
  ERRORES.FECHA_FUTURA,
  ERRORES.TOTAL_NO_COINCIDE,
  ERRORES.LINEAS_NO_COINCIDEN,
  ERRORES.MONTO_EXCEDIDO,
];

export const comprobantesProveedorOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar las facturas y las notas de crédito de los proveedores',
    descripcion:
      'Búsqueda por razón social del proveedor o número del comprobante (`q`): «FA-A 0001-00001234», «1-1234» o ' +
      '«1234». Filtros por proveedor, tipo, estado, rango de días de emisión (`desde` y `hasta`, inclusive) y ' +
      '`soloVigentes`, que omite los anulados. Lo más reciente primero, salvo otra dirección.',
    permiso: 'compras:gestionar',
    query: comprobanteProveedorPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de comprobantes.',
      esquema: respuestaPagina(comprobanteProveedorFilaDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/ordenes-por-facturar',
    resumen: 'Buscar las órdenes de un proveedor que admiten una factura',
    descripcion:
      'Órdenes ENVIADA o PARCIALMENTE_RECIBIDA con alguna cantidad por consumir: de bienes, cuando la factura llega antes ' +
      'que el remito, o de servicios. Búsqueda por número (`q`). Cada una con su condición de pago y sus líneas, con lo ' +
      'pendiente, que precarga la factura, y los máximos que admiten las tolerancias.',
    permiso: 'compras:gestionar',
    query: porFacturarPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de órdenes por facturar.',
      esquema: respuestaPagina(ordenPorFacturarDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/remitos-por-facturar',
    resumen: 'Buscar los remitos de un proveedor con mercadería sin factura',
    descripcion:
      'Recepciones con algún ítem que ninguna factura cubre por completo. Búsqueda por número de remito (`q`). Cada una ' +
      'con las órdenes de sus ítems y, por ítem, la cantidad sin factura y el precio de su línea de orden.',
    permiso: 'compras:gestionar',
    query: porFacturarPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de remitos por facturar.',
      esquema: respuestaPagina(remitoPorFacturarDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/propuesta',
    resumen: 'Obtener lo que propone el formulario de una factura',
    descripcion:
      'Letra según la condición tributaria del proveedor y la del negocio, tolerancia total, tasa de mora del proveedor y ' +
      'su condición de pago habitual, si está activa, para una factura sin orden.',
    permiso: 'compras:gestionar',
    query: propuestaQuerySchema,
    respuesta: { status: 200, descripcion: 'Propuesta para la factura.', esquema: respuestaDatos(propuestaFacturaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un comprobante de un proveedor',
    descripcion:
      'Cabecera con sus importes, orden, remitos, factura referida y notas de crédito, y líneas con el desvío contra el ' +
      'precio de la orden y su imputación: lo facturado, lo que declaran los remitos y la cobertura.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Detalle del comprobante.',
      esquema: respuestaDatos(comprobanteProveedorDetalleDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id/archivo',
    resumen: 'Obtener el archivo del comprobante',
    descripcion: 'Devuelve el comprobante tal como se adjuntó, para descargar. Responde 404 si no lo tiene.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Archivo del comprobante.', binaria: [...TIPOS_DOCUMENTO] },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Registrar la factura de un proveedor',
    descripcion:
      'En una sola operación, según el documento que llegó primero: contra la orden que consume (`ordenId`), si llegó ' +
      'antes que el remito o es de servicios; contra los remitos que llegaron antes (`recepcionIds`), sin consumir la ' +
      'orden; o, con `compras:registrar-sin-orden`, sin orden. Una factura corresponde a una sola orden, de la que copia ' +
      'la condición de pago y la tasa de mora; sin orden, se elige la condición. El total es la suma del neto, el IVA, el ' +
      'exento y las percepciones, y los subtotales suman el neto más el exento. Si supera la tolerancia de cantidad, de ' +
      'precio o total, el error informa cada valor con su máximo y su exceso (`excesos`); se registra con ' +
      '`compras:aprobar-tolerancia` y `motivoAprobacion`. Los errores de una línea apuntan a `lineas.N.<campo>`.',
    permiso: 'compras:gestionar',
    body: facturaAltaSchema,
    respuesta: {
      status: 201,
      descripcion: 'Factura registrada.',
      esquema: respuestaDatos(comprobanteProveedorDetalleDto),
    },
    errores: [
      ERRORES.PROVEEDOR_NO_DISPONIBLE,
      ...ERRORES_FISCALES,
      ERRORES.ASOCIACION_MIXTA,
      ERRORES.SIN_ORDEN_NO_PERMITIDA,
      ERRORES.ORDEN_NO_DISPONIBLE,
      ERRORES.REMITO_NO_DISPONIBLE,
      ERRORES.REMITO_SIN_LINEAS,
      ERRORES.VARIAS_ORDENES,
      ERRORES.LINEA_ORDEN_INVALIDA,
      ERRORES.LINEA_REMITO_INVALIDA,
      ERRORES.VARIANTE_NO_DISPONIBLE,
      ERRORES.VARIANTE_EN_ORDEN,
      ERRORES.TIPO_DISTINTO,
      ERRORES.BIEN_SIN_REMITO,
      ERRORES.LINEA_REPETIDA,
      ERRORES.CONDICION_NO_DISPONIBLE,
      ERRORES.TOLERANCIA_SUPERADA,
      ERRORES.MOTIVO_APROBACION_REQUERIDO,
    ],
  },
  {
    metodo: 'post',
    ruta: '/notas-credito',
    resumen: 'Registrar una nota de crédito de un proveedor',
    descripcion:
      'Referencia una factura no anulada, de la que toma el proveedor y la letra. Cada línea acredita unidades de una ' +
      'línea de la factura o, con cantidad 0, solo un importe. Con `lineaRecepcionId` cubre una incidencia resuelta con ' +
      'NOTA_CREDITO_PROVEEDOR y no cuenta para la imputación. La suma de las notas no supera el total de la factura. ' +
      'Queda IMPUTADA al registrarse y su importe suma saldo a favor.',
    permiso: 'compras:gestionar',
    body: notaCreditoAltaSchema,
    respuesta: {
      status: 201,
      descripcion: 'Nota de crédito registrada.',
      esquema: respuestaDatos(comprobanteProveedorDetalleDto),
    },
    errores: [
      ERRORES.FACTURA_NO_ACREDITABLE,
      ...ERRORES_FISCALES,
      ERRORES.LINEA_FACTURA_INVALIDA,
      ERRORES.CANTIDAD_ACREDITABLE_SUPERADA,
      ERRORES.INCIDENCIA_NO_DISPONIBLE,
      ERRORES.CANTIDAD_INCIDENCIA_SUPERADA,
      ERRORES.IMPORTE_ACREDITABLE_SUPERADO,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/anular',
    resumen: 'Anular un comprobante de un proveedor',
    descripcion:
      'Una factura se anula si no tiene compromisos pagados, notas de crédito vigentes ni remitos registrados contra ' +
      'ella: elimina sus compromisos y libera lo que consumió de su orden. Una nota de crédito, si el saldo a favor disponible del proveedor alcanza su importe. En ' +
      'ambos casos se recalcula la imputación de los documentos asociados. El detalle informa `anulable` y el ' +
      'impedimento. Su número no vuelve a registrarse.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Comprobante anulado.',
      esquema: respuestaDatos(comprobanteProveedorDetalleDto),
    },
    errores: [ERRORES.YA_ANULADO, ERRORES.CON_PAGOS, ERRORES.CON_NOTAS, ERRORES.CON_REMITOS, ERRORES.SALDO_UTILIZADO],
  },
  {
    metodo: 'post',
    ruta: '/:id/archivo',
    resumen: 'Adjuntar el archivo del comprobante',
    descripcion:
      'Recibe el comprobante escaneado como cuerpo binario, PDF, JPG, PNG o WebP, de hasta 10 MB. Se adjunta una sola ' +
      'vez, después de registrar el comprobante, y no se reemplaza.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    cuerpoBinario: [...TIPOS_DOCUMENTO],
    respuesta: {
      status: 201,
      descripcion: 'Comprobante con su archivo adjunto.',
      esquema: respuestaDatos(comprobanteProveedorDetalleDto),
    },
    errores: [ERRORES.ARCHIVO_FORMATO, ERRORES.ARCHIVO_YA_ADJUNTO],
  },
];
