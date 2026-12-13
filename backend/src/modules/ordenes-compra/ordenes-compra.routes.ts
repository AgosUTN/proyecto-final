import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { ERRORES as ERRORES_FISCALES } from '../datos-fiscales/datos-fiscales.errors';
import { controller } from './ordenes-compra.controller';
import { ordenCompraDetalleDto, ordenCompraFilaDto, varianteElegibleDto } from './ordenes-compra.dto';
import { ERRORES } from './ordenes-compra.errors';
import {
  cierreConFaltanteSchema,
  ordenCompraAltaSchema,
  ordenCompraPaginaSchema,
  varianteElegiblePaginaSchema,
} from './ordenes-compra.schemas';

export const ordenesCompraRouter = Router();

ordenesCompraRouter.get(
  '/',
  requirePermission('compras:gestionar'),
  validar({ query: ordenCompraPaginaSchema }),
  controller.listar,
);
// Antes de `/:id`, para que no se interprete como un id
ordenesCompraRouter.get(
  '/variantes-elegibles',
  requirePermission('compras:gestionar'),
  validar({ query: varianteElegiblePaginaSchema }),
  controller.variantesElegibles,
);
ordenesCompraRouter.get(
  '/:id',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
ordenesCompraRouter.get(
  '/:id/archivo',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.archivo,
);
ordenesCompraRouter.post(
  '/',
  requirePermission('compras:gestionar'),
  validar({ body: ordenCompraAltaSchema }),
  controller.crear,
);
ordenesCompraRouter.post(
  '/:id/cancelar',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.cancelar,
);
ordenesCompraRouter.post(
  '/:id/cerrar-con-faltante',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema, body: cierreConFaltanteSchema }),
  controller.cerrarConFaltante,
);

export const ordenesCompraOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar las órdenes de compra',
    descripcion:
      'Búsqueda por número, razón social o CUIT del proveedor (`q`). Filtros por estado, proveedor y rango de días de ' +
      'emisión (`desde` y `hasta`, inclusive). Lo más reciente primero, salvo otra dirección.',
    permiso: 'compras:gestionar',
    query: ordenCompraPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de órdenes de compra.', esquema: respuestaPagina(ordenCompraFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/variantes-elegibles',
    resumen: 'Buscar las variantes que pueden agregarse a una orden',
    descripcion:
      'Variantes activas de productos activos que tienen al proveedor entre sus proveedores (RNS-OC-10) y, con ' +
      '`tipo`, del tipo de las demás líneas. Búsqueda por SKU, nombre o código interno del producto (`q`). Cada una ' +
      'con el costo vigente de su producto, que precarga el precio de la línea.',
    permiso: 'compras:gestionar',
    query: varianteElegiblePaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de variantes elegibles.',
      esquema: respuestaPagina(varianteElegibleDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener una orden de compra',
    descripcion:
      'Cabecera, condición de pago copiada y líneas con sus cantidades recibida, consumida, facturada y pendiente.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle de la orden.', esquema: respuestaDatos(ordenCompraDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Guardar una orden de compra',
    descripcion:
      'La orden queda emitida, en estado ENVIADA, con el número siguiente del año (`OC-AAAA-NNNN`), la fecha de ' +
      'emisión, la de entrega estimada (emisión más el plazo de entrega del proveedor) y las copias de la condición ' +
      'de pago y de la tasa de mora del proveedor. De 1 a 100 líneas, cada variante una sola vez y todas del mismo ' +
      'tipo. El monto total no es menor que el monto mínimo de compra del proveedor (RNS-OC-09). Los errores de una ' +
      'línea apuntan a `lineas.N.varianteId`.',
    permiso: 'compras:gestionar',
    body: ordenCompraAltaSchema,
    respuesta: { status: 201, descripcion: 'Orden guardada.', esquema: respuestaDatos(ordenCompraDetalleDto) },
    errores: [
      ERRORES.PROVEEDOR_NO_DISPONIBLE,
      ERRORES.CONDICION_NO_DISPONIBLE,
      ERRORES.VARIANTE_REPETIDA,
      ERRORES.VARIANTE_NO_DISPONIBLE,
      ERRORES.VARIANTE_DE_OTRO_PROVEEDOR,
      ERRORES.TIPOS_MEZCLADOS,
      ERRORES.MONTO_MINIMO,
      ERRORES.MONTO_EXCEDIDO,
    ],
  },
  {
    metodo: 'post',
    ruta: '/:id/cancelar',
    resumen: 'Cancelar una orden de compra',
    descripcion: 'Solo una orden ENVIADA sin recepciones ni facturas no anuladas.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Orden cancelada.', esquema: respuestaDatos(ordenCompraDetalleDto) },
    errores: [ERRORES.NO_CANCELABLE, ERRORES.CON_DOCUMENTOS],
  },
  {
    metodo: 'post',
    ruta: '/:id/cerrar-con-faltante',
    resumen: 'Cerrar una orden de compra con faltante',
    descripcion:
      'Solo una orden PARCIALMENTE_RECIBIDA, con un motivo de hasta 500 caracteres (RNS-OC-07). Pasa a ' +
      'COMPLETADA_CON_FALTANTE, deja de admitir remitos y facturas, y lo no recibido deja de contar como pendiente.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    body: cierreConFaltanteSchema,
    respuesta: {
      status: 200,
      descripcion: 'Orden cerrada con faltante.',
      esquema: respuestaDatos(ordenCompraDetalleDto),
    },
    errores: [ERRORES.NO_CERRABLE],
  },
  {
    metodo: 'get',
    ruta: '/:id/archivo',
    resumen: 'Obtener el PDF de una orden de compra',
    descripcion:
      'Orden en hoja A4 para descargar: los datos fiscales del negocio, el proveedor, la condición de pago y el interés ' +
      'copiados en la orden, las líneas con su total, las observaciones y quien la emitió. La orden cancelada lleva la ' +
      'leyenda «Orden cancelada»; la cerrada con faltante, «Cerrada con faltante» y su motivo. Se genera en cada ' +
      'pedido y no se guarda, porque refleja el estado de la orden. Requiere el CUIT y la razón social del negocio.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'PDF de la orden de compra.', binaria: ['application/pdf'] },
    errores: [ERRORES_FISCALES.INCOMPLETOS],
  },
];
