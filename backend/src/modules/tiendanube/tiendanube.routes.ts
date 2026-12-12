import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../shared/auth/require-permission';
import { validar } from '../../shared/http/validar';
import { respuestaDatos } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './tiendanube.controller';
import {
  conexionTiendanubeDto,
  direccionAutorizacionDto,
  importacionCategoriasDto,
  publicacionResumenDto,
  publicacionTiendanubeDto,
} from './tiendanube.dto';
import { ERRORES } from './tiendanube.errors';
import {
  aplicacionTiendanubeSchema,
  productoIdParamsSchema,
  publicacionesQuerySchema,
  retornoQuerySchema,
  sinParametrosSchema,
} from './tiendanube.schemas';

export const tiendanubeRouter = Router();

tiendanubeRouter.get(
  '/conexion',
  requirePermission('parametros:editar'),
  validar({ query: sinParametrosSchema }),
  controller.conexion,
);
tiendanubeRouter.put(
  '/aplicacion',
  requirePermission('parametros:editar'),
  validar({ body: aplicacionTiendanubeSchema }),
  controller.guardarAplicacion,
);
tiendanubeRouter.post(
  '/categorias/importar',
  requirePermission('parametros:editar'),
  validar({ query: sinParametrosSchema }),
  controller.importarCategorias,
);
tiendanubeRouter.post(
  '/conexion/vincular',
  requirePermission('parametros:editar'),
  validar({ query: sinParametrosSchema }),
  controller.vincular,
);
tiendanubeRouter.delete(
  '/conexion',
  requirePermission('parametros:editar'),
  validar({ query: sinParametrosSchema }),
  controller.desvincular,
);
tiendanubeRouter.get(
  '/productos',
  requirePermission('productos:leer', 'productos:editar'),
  validar({ query: publicacionesQuerySchema }),
  controller.publicaciones,
);
tiendanubeRouter.get(
  '/productos/:id',
  requirePermission('productos:leer', 'productos:editar'),
  validar({ params: productoIdParamsSchema }),
  controller.publicacion,
);
tiendanubeRouter.post(
  '/productos/:id/publicar',
  requirePermission('productos:editar'),
  validar({ params: productoIdParamsSchema }),
  controller.publicar,
);

const ERRORES_DE_TIENDANUBE = [
  ERRORES.NO_VINCULADA,
  ERRORES.CREDENCIAL_INVALIDA,
  ERRORES.RECHAZO,
  ERRORES.NO_DISPONIBLE,
];

export const tiendanubeOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/conexion',
    resumen: 'Obtener la tienda online vinculada',
    descripcion: 'Con `vinculada` en falso, los demás datos son nulos. La credencial de la tienda nunca se devuelve.',
    permiso: 'parametros:editar',
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: 'Estado de la vinculación.',
      esquema: respuestaDatos(conexionTiendanubeDto),
    },
  },
  {
    metodo: 'put',
    ruta: '/aplicacion',
    resumen: 'Guardar los datos de la aplicación de Tiendanube',
    descripcion:
      'Identificador, nombre, correo electrónico de contacto y clave secreta de la aplicación del negocio en el portal ' +
      'de socios de Tiendanube. Con `secreto` nulo se conserva la clave guardada. Cambiar el identificador desvincula ' +
      'la tienda.',
    permiso: 'parametros:editar',
    body: aplicacionTiendanubeSchema,
    respuesta: {
      status: 200,
      descripcion: 'Estado de la vinculación con los datos guardados.',
      esquema: respuestaDatos(conexionTiendanubeDto),
    },
    errores: [ERRORES.SECRETO_REQUERIDO],
  },
  {
    metodo: 'post',
    ruta: '/categorias/importar',
    resumen: 'Importar las categorías de la tienda online',
    descripcion:
      'Vincula cada categoría de Tiendanube con la del sistema que tiene su nombre bajo la misma categoría superior o, ' +
      'si no existe, la crea con las reglas de las categorías. Informa las que no se importaron, con el motivo.',
    permiso: 'parametros:editar',
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: 'Resultado de la importación.',
      esquema: respuestaDatos(importacionCategoriasDto),
    },
    errores: [...ERRORES_DE_TIENDANUBE, ERRORES.APLICACION_NO_CONFIGURADA],
  },
  {
    metodo: 'post',
    ruta: '/conexion/vincular',
    resumen: 'Iniciar la vinculación de la tienda online',
    descripcion:
      'Devuelve la dirección de Tiendanube donde se autoriza la aplicación. La autorización vence a los diez minutos; ' +
      'al completarla, Tiendanube redirige al retorno público (`GET /api/tiendanube-retorno`).',
    permiso: 'parametros:editar',
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: 'Dirección de autorización.',
      esquema: respuestaDatos(direccionAutorizacionDto),
    },
    errores: [ERRORES.APLICACION_NO_CONFIGURADA],
  },
  {
    metodo: 'delete',
    ruta: '/conexion',
    resumen: 'Desvincular la tienda online',
    descripcion: 'Elimina la credencial de la tienda. Las publicaciones se conservan como referencia.',
    permiso: 'parametros:editar',
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: 'Tienda desvinculada.',
      esquema: respuestaDatos(conexionTiendanubeDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/productos',
    resumen: 'Obtener el estado de la publicación de varios productos',
    descripcion:
      'Para la columna Tiendanube del listado de productos. Los productos que nunca se publicaron no figuran en la ' +
      'respuesta.',
    permiso: ['productos:leer', 'productos:editar'],
    query: publicacionesQuerySchema,
    respuesta: {
      status: 200,
      descripcion: 'Publicaciones de los productos indicados.',
      esquema: respuestaDatos(z.array(publicacionResumenDto)),
    },
  },
  {
    metodo: 'get',
    ruta: '/productos/:id',
    resumen: 'Obtener la publicación de un producto en la tienda online',
    descripcion:
      'Con `estado` nulo, el producto nunca se publicó. `avisos` informa los datos que faltan para el envío.',
    permiso: ['productos:leer', 'productos:editar'],
    params: productoIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Publicación del producto.',
      esquema: respuestaDatos(publicacionTiendanubeDto),
    },
  },
  {
    metodo: 'post',
    ruta: '/productos/:id/publicar',
    resumen: 'Publicar un producto en la tienda online o actualizar su publicación',
    descripcion:
      'Publica el producto con sus variantes activas, el precio vigente, el stock disponible, las fotos y la categoría. ' +
      'Si ya está publicado, envía los cambios; sin cambios desde la última sincronización, no envía nada. Si el ' +
      'producto ya no existe en Tiendanube, la publicación queda `DESVINCULADO`. Un rechazo informa el motivo en ' +
      '`detalle`.',
    permiso: 'productos:editar',
    params: productoIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Publicación actualizada.',
      esquema: respuestaDatos(publicacionTiendanubeDto),
    },
    errores: [
      ...ERRORES_DE_TIENDANUBE,
      ERRORES.APLICACION_NO_CONFIGURADA,
      ERRORES.PRODUCTO_SERVICIO,
      ERRORES.PRODUCTO_INACTIVO,
      ERRORES.SIN_PRECIO,
      ERRORES.SKU_EXISTENTE,
      ERRORES.EN_CURSO,
    ],
  },
];

/** Retorno de la autorización: público, porque lo abre el navegador al volver de Tiendanube. */
export const tiendanubeRetornoRouter = Router();

tiendanubeRetornoRouter.get('/', validar({ query: retornoQuerySchema }), controller.retorno);

export const tiendanubeRetornoOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Completar la vinculación de la tienda online',
    descripcion:
      'Dirección de redirección de la aplicación de Tiendanube. Valida el `state`, canjea el código por la credencial ' +
      'de la tienda y redirige a Parámetros › Tiendanube con `vinculacion` igual a `exitosa`, `vencida`, `rechazada` ' +
      'o `no-disponible`.',
    publica: true,
    query: retornoQuerySchema,
    respuesta: {
      status: 302,
      descripcion: 'Redirección a la pantalla de Parámetros.',
    },
  },
];
