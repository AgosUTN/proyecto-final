import express, { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { DOCUMENTO_TAMANIO_MAXIMO, TIPOS_DOCUMENTO } from '../archivos/documentos';
import { varianteElegibleDto } from '../ordenes-compra/ordenes-compra.dto';
import { ordenPorRecibirPaginaSchema } from '../ordenes-compra/ordenes-compra.schemas';
import { controller } from './recepciones.controller';
import { facturaPorRecibirDto, incidenciaDto, ordenPorRecibirDto, recepcionDetalleDto, recepcionFilaDto } from './recepciones.dto';
import { ERRORES } from './recepciones.errors';
import {
  facturaPorRecibirPaginaSchema,
  incidenciaPaginaSchema,
  lineaParamsSchema,
  recepcionAltaSchema,
  recepcionPaginaSchema,
  resolucionSchema,
  varianteRecepcionPaginaSchema,
} from './recepciones.schemas';

export const recepcionesRouter = Router();

/**
 * El archivo del remito llega como cuerpo binario (PDF o imagen), sin dependencias de subida de archivos. El servicio
 * valida el formato real por su contenido.
 */
const cuerpoDeRemito = express.raw({ type: [...TIPOS_DOCUMENTO], limit: DOCUMENTO_TAMANIO_MAXIMO });

recepcionesRouter.get(
  '/',
  requirePermission('recepciones:registrar', 'recepciones:resolver'),
  validar({ query: recepcionPaginaSchema }),
  controller.listar,
);
// Antes de `/:id`, para que no se interpreten como un id
recepcionesRouter.get(
  '/ordenes-por-recibir',
  requirePermission('recepciones:registrar'),
  validar({ query: ordenPorRecibirPaginaSchema }),
  controller.ordenesPorRecibir,
);
recepcionesRouter.get(
  '/facturas-por-recibir',
  requirePermission('recepciones:registrar'),
  validar({ query: facturaPorRecibirPaginaSchema }),
  controller.facturasPorRecibir,
);
recepcionesRouter.get(
  '/variantes',
  requirePermission('recepciones:registrar'),
  validar({ query: varianteRecepcionPaginaSchema }),
  controller.variantes,
);
recepcionesRouter.get(
  '/incidencias',
  requirePermission('recepciones:resolver'),
  validar({ query: incidenciaPaginaSchema }),
  controller.incidencias,
);
recepcionesRouter.get(
  '/:id',
  requirePermission('recepciones:registrar', 'recepciones:resolver'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
recepcionesRouter.get(
  '/:id/remito/archivo',
  requirePermission('recepciones:registrar', 'recepciones:resolver'),
  validar({ params: idParamsSchema }),
  controller.archivoRemito,
);
recepcionesRouter.post(
  '/',
  requirePermission('recepciones:registrar'),
  validar({ body: recepcionAltaSchema }),
  controller.crear,
);
recepcionesRouter.post(
  '/:id/remito',
  requirePermission('recepciones:registrar'),
  cuerpoDeRemito,
  validar({ params: idParamsSchema }),
  controller.adjuntarRemito,
);
recepcionesRouter.post(
  '/lineas/:lineaId/resolucion',
  requirePermission('recepciones:resolver'),
  validar({ params: lineaParamsSchema, body: resolucionSchema }),
  controller.resolver,
);

export const recepcionesOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar las recepciones de mercadería',
    descripcion:
      'Búsqueda por número de remito o razón social del proveedor (`q`). Filtros por proveedor, rango de días de ' +
      'recepción (`desde` y `hasta`, inclusive) y `conIncidencias` (líneas no conformes o con faltante sin resolver). ' +
      'Lo más reciente primero, salvo otra dirección.',
    permiso: ['recepciones:registrar', 'recepciones:resolver'],
    query: recepcionPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de recepciones.', esquema: respuestaPagina(recepcionFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/ordenes-por-recibir',
    resumen: 'Buscar las órdenes de un proveedor que pueden recibir un remito',
    descripcion:
      'Órdenes de bienes del proveedor, ENVIADA o PARCIALMENTE_RECIBIDA, con alguna línea con cantidad por consumir. ' +
      'Búsqueda por número (`q`). Cada una con todas sus líneas: lo pendiente sin tolerancia, que precarga la ' +
      'recepción, y el máximo que admite la tolerancia de cantidad (0 en una línea ya consumida).',
    permiso: 'recepciones:registrar',
    query: ordenPorRecibirPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de órdenes por recibir.',
      esquema: respuestaPagina(ordenPorRecibirDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/facturas-por-recibir',
    resumen: 'Buscar las facturas de un proveedor que esperan un remito',
    descripcion:
      'Facturas de bienes PENDIENTES que llegaron antes que el remito, con alguna cantidad que ningún remito declaró y ' +
      'cuya orden no se cerró con faltante. Búsqueda por número (`q`). Cada una con lo que le falta cubrir, que precarga ' +
      'la recepción.',
    permiso: 'recepciones:registrar',
    query: facturaPorRecibirPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de facturas por recibir.',
      esquema: respuestaPagina(facturaPorRecibirDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/variantes',
    resumen: 'Buscar las variantes del proveedor para agregar a una recepción',
    descripcion:
      'Variantes activas de bienes activos que tienen al proveedor entre sus proveedores, para agregar una que no ' +
      'figura en las órdenes (RNS-REC-04). Búsqueda por SKU, nombre o código interno del producto (`q`).',
    permiso: 'recepciones:registrar',
    query: varianteRecepcionPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de variantes.', esquema: respuestaPagina(varianteElegibleDto) },
  },
  {
    metodo: 'get',
    ruta: '/incidencias',
    resumen: 'Listar las incidencias sin resolver',
    descripcion:
      'Líneas no conformes y líneas con faltante según el remito que todavía no tienen resolución (CUU4.4), con su ' +
      'recepción, su proveedor, su orden y su variante. Filtros por proveedor y recepción. Lo más reciente primero.',
    permiso: 'recepciones:resolver',
    query: incidenciaPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de incidencias.', esquema: respuestaPagina(incidenciaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener una recepción',
    descripcion:
      'Cabecera, órdenes y facturas asociadas, líneas con su estado, su faltante y su resolución, y los movimientos de stock que ' +
      'generó.',
    permiso: ['recepciones:registrar', 'recepciones:resolver'],
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle de la recepción.', esquema: respuestaDatos(recepcionDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Registrar una recepción',
    descripcion:
      'Registra el remito en una sola operación, contra una o más órdenes del proveedor (`ordenIds`), contra las facturas ' +
      'que llegaron antes (`facturaIds`) o, con `compras:registrar-sin-orden`, sin asociación. Contra facturas, cada ' +
      'línea corresponde a una línea de ellas, no hay tolerancia y la orden no se consume de nuevo. Cada ítem (línea de orden o variante) tiene una línea por estado; ' +
      'la cantidad del remito va en la conforme o, si no la hay, en la primera no conforme (RNS-REC-08). Las ' +
      'unidades conformes entran al stock y suman lo recibido en la orden, que pasa a PARCIALMENTE_RECIBIDA o a ' +
      'COMPLETADA. Si un ítem supera la tolerancia de cantidad, el error informa cada línea con su máximo y su exceso ' +
      '(`excesos`); se registra con `compras:aprobar-tolerancia` y `motivoAprobacion`. Los errores de una línea ' +
      'apuntan a `lineas.N.<campo>`.',
    permiso: 'recepciones:registrar',
    body: recepcionAltaSchema,
    respuesta: { status: 201, descripcion: 'Recepción registrada.', esquema: respuestaDatos(recepcionDetalleDto) },
    errores: [
      ERRORES.PROVEEDOR_NO_DISPONIBLE,
      ERRORES.REMITO_DUPLICADO,
      ERRORES.FECHA_FUTURA,
      ERRORES.SIN_ORDEN_NO_PERMITIDA,
      ERRORES.ASOCIACION_MIXTA,
      ERRORES.ORDEN_NO_DISPONIBLE,
      ERRORES.ORDEN_SIN_LINEAS,
      ERRORES.LINEA_ORDEN_INVALIDA,
      ERRORES.FACTURA_NO_DISPONIBLE,
      ERRORES.FACTURA_SIN_LINEAS,
      ERRORES.LINEA_FACTURA_INVALIDA,
      ERRORES.VARIANTE_NO_DISPONIBLE,
      ERRORES.VARIANTE_EN_ORDEN,
      ERRORES.LINEA_REPETIDA,
      ERRORES.LINEA_SIN_CANTIDAD,
      ERRORES.REMITO_EN_OTRA_LINEA,
      ERRORES.SOBRANTE_NO_ADMITIDO,
      ERRORES.TOLERANCIA_SUPERADA,
      ERRORES.MOTIVO_APROBACION_REQUERIDO,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/remito',
    resumen: 'Adjuntar el archivo del remito',
    descripcion:
      'Recibe el remito escaneado como cuerpo binario, PDF, JPG, PNG o WebP, de hasta 10 MB. Se adjunta una sola vez, ' +
      'después de registrar la recepción, y no se reemplaza.',
    permiso: 'recepciones:registrar',
    params: idParamsSchema,
    cuerpoBinario: [...TIPOS_DOCUMENTO],
    respuesta: { status: 201, descripcion: 'Recepción con el remito adjunto.', esquema: respuestaDatos(recepcionDetalleDto) },
    errores: [ERRORES.REMITO_FORMATO, ERRORES.REMITO_YA_ADJUNTO],
  },
  {
    metodo: 'get',
    ruta: '/:id/remito/archivo',
    resumen: 'Obtener el archivo del remito',
    descripcion: 'Devuelve el remito tal como se adjuntó, para descargar. Responde 404 si la recepción no lo tiene.',
    permiso: ['recepciones:registrar', 'recepciones:resolver'],
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Archivo del remito.', binaria: [...TIPOS_DOCUMENTO] },
  },
  {
    metodo: 'post',
    ruta: '/lineas/:lineaId/resolucion',
    resumen: 'Resolver la incidencia de una línea',
    descripcion:
      'Una sola vez, sin edición posterior (RNS-REC-06). Línea DAÑADO o INCORRECTO: ACEPTADO, ' +
      'NOTA_CREDITO_PROVEEDOR, DEVOLUCION_AL_PROVEEDOR o ESPERAR_REPOSICION. Línea conforme con faltante: ' +
      'ESPERAR_REPOSICION, NOTA_CREDITO_PROVEEDOR o ACEPTADO. ACEPTADO en una no conforme ingresa sus unidades al stock ' +
      'y las suma a lo recibido en la orden; ESPERAR_REPOSICION exige `fechaEntregaComprometida`, no anterior al día ' +
      'de hoy, y libera lo no recibido para que otro remito lo consuma.',
    permiso: 'recepciones:resolver',
    params: lineaParamsSchema,
    body: resolucionSchema,
    respuesta: { status: 200, descripcion: 'Recepción con la resolución.', esquema: respuestaDatos(recepcionDetalleDto) },
    errores: [
      ERRORES.SIN_INCIDENCIA,
      ERRORES.YA_RESUELTA,
      ERRORES.RESOLUCION_NO_PERMITIDA,
      ERRORES.FECHA_COMPROMETIDA_ANTERIOR,
      ERRORES.ORDEN_CERRADA,
    ],
  },
];
