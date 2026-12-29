import { Router } from "express";
import { z } from "zod";
import { requirePermission } from "../../shared/auth/require-permission";
import { validar } from "../../shared/http/validar";
import { respuestaDatos, respuestaPagina } from "../../shared/openapi/esquemas";
import type { DocRuta } from "../../shared/openapi/tipos";
import { ERRORES as ERRORES_VENTAS } from "../ventas/ventas.errors";
import { controller } from "./tiendanube.controller";
import {
  compraParaCompletarDto,
  compraTiendanubeDto,
  resultadoImportacionDto,
  envioSolicitadoDto,
  publicacionFilaDto,
  resultadoAgregarDto,
  sincronizacionTiendanubeDto,
  conexionTiendanubeDto,
  direccionAutorizacionDto,
  importacionCategoriasDto,
  publicacionResumenDto,
  publicacionTiendanubeDto,
} from "./tiendanube.dto";
import { ERRORES } from "./tiendanube.errors";
import {
  compraCompletarSchema,
  compraIdParamsSchema,
  compraPaginaSchema,
  ventaIdParamsSchema,
  agregarProductosSchema,
  configuracionSincronizacionSchema,
  envioSchema,
  precioTiendaSchema,
  publicacionPaginaSchema,
  aplicacionTiendanubeSchema,
  productoIdParamsSchema,
  publicacionesQuerySchema,
  retornoQuerySchema,
  sinParametrosSchema,
} from "./tiendanube.schemas";

export const tiendanubeRouter = Router();

// La vinculación y la sincronización se leen también desde la tienda online y las ventas de la tienda
tiendanubeRouter.get(
  "/conexion",
  requirePermission("parametros:editar", "ventas:leer", "productos:editar"),
  validar({ query: sinParametrosSchema }),
  controller.conexion,
);
tiendanubeRouter.put(
  "/aplicacion",
  requirePermission("parametros:editar"),
  validar({ body: aplicacionTiendanubeSchema }),
  controller.guardarAplicacion,
);
tiendanubeRouter.post(
  "/categorias/importar",
  requirePermission("parametros:editar"),
  validar({ query: sinParametrosSchema }),
  controller.importarCategorias,
);
tiendanubeRouter.post(
  "/conexion/vincular",
  requirePermission("parametros:editar"),
  validar({ query: sinParametrosSchema }),
  controller.vincular,
);
tiendanubeRouter.delete(
  "/conexion",
  requirePermission("parametros:editar"),
  validar({ query: sinParametrosSchema }),
  controller.desvincular,
);
tiendanubeRouter.get(
  "/productos",
  requirePermission("productos:leer", "productos:editar"),
  validar({ query: publicacionesQuerySchema }),
  controller.publicaciones,
);
tiendanubeRouter.get(
  "/productos/:id",
  requirePermission("productos:leer", "productos:editar"),
  validar({ params: productoIdParamsSchema }),
  controller.publicacion,
);
tiendanubeRouter.post(
  "/productos/:id/publicar",
  requirePermission("productos:editar"),
  validar({ params: productoIdParamsSchema }),
  controller.publicar,
);

tiendanubeRouter.get(
  "/sincronizacion",
  requirePermission("parametros:editar", "ventas:leer", "productos:editar"),
  validar({ query: sinParametrosSchema }),
  controller.sincronizacion,
);
tiendanubeRouter.put(
  "/sincronizacion",
  requirePermission("parametros:editar"),
  validar({ body: configuracionSincronizacionSchema }),
  controller.guardarSincronizacion,
);
tiendanubeRouter.post(
  "/verificar",
  requirePermission("parametros:editar"),
  validar({ query: sinParametrosSchema }),
  controller.verificar,
);
tiendanubeRouter.get(
  "/publicaciones",
  requirePermission("productos:editar", "parametros:editar"),
  validar({ query: publicacionPaginaSchema }),
  controller.listarIntegracion,
);
tiendanubeRouter.post(
  "/publicaciones",
  requirePermission("productos:editar"),
  validar({ body: agregarProductosSchema }),
  controller.agregar,
);
tiendanubeRouter.post(
  "/publicaciones/enviar",
  requirePermission("productos:editar"),
  validar({ body: envioSchema }),
  controller.enviar,
);
tiendanubeRouter.delete(
  "/productos/:id",
  requirePermission("productos:editar"),
  validar({ params: productoIdParamsSchema }),
  controller.quitar,
);
tiendanubeRouter.put(
  "/productos/:id/precio",
  requirePermission("precios:editar"),
  validar({ params: productoIdParamsSchema, body: precioTiendaSchema }),
  controller.guardarPrecio,
);

tiendanubeRouter.get(
  "/compras",
  requirePermission("ventas:leer", "parametros:editar"),
  validar({ query: compraPaginaSchema }),
  controller.listarCompras,
);
tiendanubeRouter.post(
  "/compras/importar",
  requirePermission("ventas:registrar", "parametros:editar"),
  validar({ query: sinParametrosSchema }),
  controller.importarCompras,
);
tiendanubeRouter.get(
  "/compras/venta/:ventaId",
  requirePermission("ventas:leer", "ventas:registrar", "ventas:editar", "pedidos:gestionar"),
  validar({ params: ventaIdParamsSchema }),
  controller.compraDeVenta,
);
tiendanubeRouter.post(
  "/compras/:id/reintentar",
  requirePermission("ventas:registrar", "parametros:editar"),
  validar({ params: compraIdParamsSchema }),
  controller.reintentarCompra,
);
tiendanubeRouter.post(
  "/compras/:id/informar-envio",
  requirePermission("pedidos:gestionar", "ventas:registrar", "parametros:editar"),
  validar({ params: compraIdParamsSchema }),
  controller.informarEnvio,
);
tiendanubeRouter.post(
  "/compras/:id/lista-para-retirar",
  requirePermission("pedidos:gestionar", "ventas:registrar"),
  validar({ params: compraIdParamsSchema }),
  controller.listaParaRetirar,
);
tiendanubeRouter.post(
  "/compras/:id/retiro",
  requirePermission("pedidos:gestionar", "ventas:registrar"),
  validar({ params: compraIdParamsSchema }),
  controller.registrarRetiro,
);
tiendanubeRouter.get(
  "/compras/:id/para-completar",
  requirePermission("ventas:editar"),
  validar({ params: compraIdParamsSchema }),
  controller.compraParaCompletar,
);
tiendanubeRouter.post(
  "/compras/:id/completar",
  requirePermission("ventas:editar"),
  validar({ params: compraIdParamsSchema, body: compraCompletarSchema }),
  controller.completarCompra,
);
tiendanubeRouter.post(
  "/compras/:id/descartar",
  requirePermission("ventas:cancelar"),
  validar({ params: compraIdParamsSchema }),
  controller.descartarCompra,
);

const ERRORES_DE_TIENDANUBE = [
  ERRORES.NO_VINCULADA,
  ERRORES.CREDENCIAL_INVALIDA,
  ERRORES.RECHAZO,
  ERRORES.NO_DISPONIBLE,
];

export const tiendanubeOpenApi: DocRuta[] = [
  {
    metodo: "get",
    ruta: "/conexion",
    resumen: "Obtener la tienda online vinculada",
    descripcion:
      "Con `vinculada` en falso, los demás datos son nulos. La credencial de la tienda nunca se devuelve.",
    permiso: ["parametros:editar", "ventas:leer", "productos:editar"],
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: "Estado de la vinculación.",
      esquema: respuestaDatos(conexionTiendanubeDto),
    },
  },
  {
    metodo: "put",
    ruta: "/aplicacion",
    resumen: "Guardar los datos de la aplicación de Tiendanube",
    descripcion:
      "Identificador, nombre, correo electrónico de contacto y clave secreta de la aplicación del negocio en el portal " +
      "de socios de Tiendanube. Con `secreto` nulo se conserva la clave guardada. Cambiar el identificador desvincula " +
      "la tienda.",
    permiso: "parametros:editar",
    body: aplicacionTiendanubeSchema,
    respuesta: {
      status: 200,
      descripcion: "Estado de la vinculación con los datos guardados.",
      esquema: respuestaDatos(conexionTiendanubeDto),
    },
    errores: [ERRORES.SECRETO_REQUERIDO],
  },
  {
    metodo: "post",
    ruta: "/categorias/importar",
    resumen: "Importar las categorías de la tienda online",
    descripcion:
      "Vincula cada categoría de Tiendanube con la del sistema que tiene su nombre bajo la misma categoría superior o, " +
      "si no existe, la crea con las reglas de las categorías. Informa las que no se importaron, con el motivo.",
    permiso: "parametros:editar",
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: "Resultado de la importación.",
      esquema: respuestaDatos(importacionCategoriasDto),
    },
    errores: [...ERRORES_DE_TIENDANUBE, ERRORES.APLICACION_NO_CONFIGURADA],
  },
  {
    metodo: "post",
    ruta: "/conexion/vincular",
    resumen: "Iniciar la vinculación de la tienda online",
    descripcion:
      "Devuelve la dirección de Tiendanube donde se autoriza la aplicación. La autorización vence a los diez minutos; " +
      "al completarla, Tiendanube redirige al retorno público (`GET /api/tiendanube-retorno`).",
    permiso: "parametros:editar",
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: "Dirección de autorización.",
      esquema: respuestaDatos(direccionAutorizacionDto),
    },
    errores: [ERRORES.APLICACION_NO_CONFIGURADA],
  },
  {
    metodo: "delete",
    ruta: "/conexion",
    resumen: "Desvincular la tienda online",
    descripcion:
      "Elimina la credencial de la tienda. Las publicaciones se conservan como referencia.",
    permiso: "parametros:editar",
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: "Tienda desvinculada.",
      esquema: respuestaDatos(conexionTiendanubeDto),
    },
  },
  {
    metodo: "get",
    ruta: "/productos",
    resumen: "Obtener el estado de la publicación de varios productos",
    descripcion:
      "Para la columna Tiendanube del listado de productos. Los productos que no se agregaron a la integración no " +
      "figuran en la respuesta.",
    permiso: ["productos:leer", "productos:editar"],
    query: publicacionesQuerySchema,
    respuesta: {
      status: 200,
      descripcion: "Publicaciones de los productos indicados.",
      esquema: respuestaDatos(z.array(publicacionResumenDto)),
    },
  },
  {
    metodo: "get",
    ruta: "/productos/:id",
    resumen: "Obtener la publicación de un producto en la tienda online",
    descripcion:
      "Con `estado` nulo, el producto no se agregó a la integración. `avisos` informa los datos que faltan para el envío.",
    permiso: ["productos:leer", "productos:editar"],
    params: productoIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Publicación del producto.",
      esquema: respuestaDatos(publicacionTiendanubeDto),
    },
  },
  {
    metodo: "post",
    ruta: "/productos/:id/publicar",
    resumen:
      "Publicar un producto en la tienda online o actualizar su publicación",
    descripcion:
      "Publica el producto con sus variantes activas, el precio propio de la tienda o el de venta vigente con el " +
      "descuento vigente, el stock disponible menos el stock de seguridad, las fotos y la categoría. " +
      "Si ya está publicado, envía los cambios; sin cambios desde la última sincronización, no envía nada. Si el " +
      "producto ya no existe en Tiendanube, la publicación queda `DESVINCULADO`. Un rechazo informa el motivo en " +
      "`detalle`.",
    permiso: "productos:editar",
    params: productoIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Publicación actualizada.",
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
  {
    metodo: "get",
    ruta: "/sincronizacion",
    resumen: "Obtener la configuración y el estado de la sincronización",
    descripcion:
      "Parámetros de la sincronización (vacíos hasta que se configuran), último y próximo envío, resultado de la última " +
      "verificación, cantidad de productos de la integración en cada estado y avance del envío solicitado en curso.",
    permiso: ["parametros:editar", "ventas:leer", "productos:editar"],
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: "Estado de la sincronización.",
      esquema: respuestaDatos(sincronizacionTiendanubeDto),
    },
  },
  {
    metodo: "put",
    ruta: "/sincronizacion",
    resumen: "Guardar la configuración de la sincronización",
    descripcion:
      "La sincronización automática exige la frecuencia, que es la misma para los productos y las compras. " +
      "Cambiar el stock de seguridad deja pendientes de envío todos los productos publicados. Sin hora diaria, no se " +
      "realiza la actualización diaria. La importación de las compras exige el día desde el que se importan; `importarCompras` e `importarDesde` sin indicar conservan lo guardado.",
    permiso: "parametros:editar",
    body: configuracionSincronizacionSchema,
    respuesta: {
      status: 200,
      descripcion: "Estado de la sincronización con la configuración guardada.",
      esquema: respuestaDatos(sincronizacionTiendanubeDto),
    },
    errores: [ERRORES.FRECUENCIA_REQUERIDA, ERRORES.IMPORTAR_DESDE_REQUERIDO],
  },
  {
    metodo: "post",
    ruta: "/verificar",
    resumen: "Verificar la tienda online",
    descripcion:
      "Recorre los productos de Tiendanube: desvincula las publicaciones cuyo producto ya no existe, envía de nuevo las " +
      "que tienen un precio o un stock distinto del que corresponde e informa los productos de la tienda sin vínculo.",
    permiso: "parametros:editar",
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion:
        "Estado de la sincronización con el resultado de la verificación.",
      esquema: respuestaDatos(sincronizacionTiendanubeDto),
    },
    errores: ERRORES_DE_TIENDANUBE,
  },
  {
    metodo: "get",
    ruta: "/publicaciones",
    resumen: "Listar los productos agregados a la integración",
    descripcion:
      "Con el precio y el stock que se publican. `estado` filtra por estado; `PENDIENTE`, los que tienen cambios sin " +
      "enviar. `q` busca por nombre o código interno.",
    permiso: ["productos:editar", "parametros:editar"],
    query: publicacionPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: "Página de productos de la integración.",
      esquema: respuestaPagina(publicacionFilaDto),
    },
  },
  {
    metodo: "post",
    ruta: "/publicaciones",
    resumen: "Agregar productos a la integración",
    descripcion:
      "Cada producto queda «Sin enviar» hasta que se envía desde Integraciones; no se comunica con Tiendanube. Los " +
      "servicios no se agregan y se informan en `omitidos`.",
    permiso: "productos:editar",
    body: agregarProductosSchema,
    respuesta: {
      status: 200,
      descripcion: "Resultado del alta.",
      esquema: respuestaDatos(resultadoAgregarDto),
    },
  },
  {
    metodo: "post",
    ruta: "/publicaciones/enviar",
    resumen: "Enviar productos a la tienda online",
    descripcion:
      "Solicita el envío de los productos indicados o, sin `productoIds`, de todos los agregados. Se realiza en segundo " +
      "plano, sin esperar la frecuencia; su avance se informa en `GET /sincronizacion`.",
    permiso: "productos:editar",
    body: envioSchema,
    respuesta: {
      status: 200,
      descripcion: "Cantidad de productos cuyo envío quedó solicitado.",
      esquema: respuestaDatos(envioSolicitadoDto),
    },
  },
  {
    metodo: "delete",
    ruta: "/productos/:id",
    resumen: "Quitar un producto de la integración",
    descripcion:
      "Si el producto está en Tiendanube, lo elimina de la tienda. Si Tiendanube no lo elimina, sigue agregado.",
    permiso: "productos:editar",
    params: productoIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Publicación del producto, con `estado` nulo.",
      esquema: respuestaDatos(publicacionTiendanubeDto),
    },
    errores: [...ERRORES_DE_TIENDANUBE, ERRORES.NO_AGREGADO],
  },
  {
    metodo: "put",
    ruta: "/productos/:id/precio",
    resumen: "Guardar el precio propio del producto en la tienda",
    descripcion:
      "Con `precio` nulo se publica el precio de venta vigente. No modifica el precio de venta ni su historial. Si el " +
      "producto está en Tiendanube, queda pendiente de envío.",
    permiso: "precios:editar",
    params: productoIdParamsSchema,
    body: precioTiendaSchema,
    respuesta: {
      status: 200,
      descripcion: "Publicación del producto con el precio guardado.",
      esquema: respuestaDatos(publicacionTiendanubeDto),
    },
    errores: [ERRORES.NO_AGREGADO],
  },
  {
    metodo: "get",
    ruta: "/compras",
    resumen: "Listar las compras de la tienda importadas",
    descripcion:
      "Compras de Tiendanube importadas como ventas, con su venta. `estado` y `entrega` filtran; `q` busca por número " +
      "de compra, comprador o documento.",
    permiso: ["ventas:leer", "parametros:editar"],
    query: compraPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: "Página de compras de la tienda.",
      esquema: respuestaPagina(compraTiendanubeDto),
    },
  },
  {
    metodo: "post",
    ruta: "/compras/importar",
    resumen: "Importar las compras de la tienda",
    descripcion:
      "Lee en Tiendanube las compras modificadas desde la última importación: registra como venta pendiente cada compra " +
      "nueva, registra el pago de las pagadas y cancela la venta de las canceladas. Una compra que no puede registrarse " +
      "queda con problema, con su motivo.",
    permiso: ["ventas:registrar", "parametros:editar"],
    query: sinParametrosSchema,
    respuesta: {
      status: 200,
      descripcion: "Resultado de la importación.",
      esquema: respuestaDatos(resultadoImportacionDto),
    },
    errores: [
      ...ERRORES_DE_TIENDANUBE,
      ERRORES.IMPORTACION_INACTIVA,
      ERRORES.SIN_PERMISO_COMPRAS,
    ],
  },
  {
    metodo: "get",
    ruta: "/compras/venta/:ventaId",
    resumen: "Obtener la compra de la tienda que registró una venta",
    descripcion:
      "Responde `datos` nulo si la venta no ingresó desde la tienda online. Incluye el seguimiento de la entrega y lo " +
      "informado a Tiendanube.",
    permiso: ["ventas:leer", "ventas:registrar", "ventas:editar", "pedidos:gestionar"],
    params: ventaIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Compra de la tienda, o nulo.",
      esquema: respuestaDatos(compraTiendanubeDto.nullable()),
    },
  },
  {
    metodo: "post",
    ruta: "/compras/:id/informar-envio",
    resumen: "Informar en el momento los avisos de entrega de una compra",
    descripcion:
      "Informa a Tiendanube, sin esperar la próxima sincronización, los avisos pendientes de la preparación, el despacho, " +
      "la entrega o el retiro de la compra. Un aviso que no se acepta conserva el motivo en el seguimiento y se reintenta.",
    permiso: ["pedidos:gestionar", "ventas:registrar", "parametros:editar"],
    params: compraIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Compra con el seguimiento actualizado.",
      esquema: respuestaDatos(compraTiendanubeDto),
    },
    errores: [
      ERRORES.NO_VINCULADA,
      ERRORES.SIN_PERMISO_ENVIOS,
      ERRORES.SIN_AVISOS_PENDIENTES,
    ],
  },
  {
    metodo: "post",
    ruta: "/compras/:id/lista-para-retirar",
    resumen: "Marcar lista para retirar una compra que se retira en el local",
    descripcion:
      "Registra que la mercadería está separada para el retiro. Tiendanube marca la compra lista para retirar y avisa al " +
      "comprador, en la próxima sincronización.",
    permiso: ["pedidos:gestionar", "ventas:registrar"],
    params: compraIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Compra lista para retirar.",
      esquema: respuestaDatos(compraTiendanubeDto),
    },
    errores: [
      ERRORES.COMPRA_SIN_RETIRO,
      ERRORES.RETIRO_NO_DISPONIBLE,
      ERRORES.LISTA_PARA_RETIRAR,
    ],
  },
  {
    metodo: "post",
    ruta: "/compras/:id/retiro",
    resumen: "Registrar el retiro en el local de una compra",
    descripcion:
      "La venta de la compra pasa a entregada y Tiendanube marca la compra como entregada, en la próxima sincronización.",
    permiso: ["pedidos:gestionar", "ventas:registrar"],
    params: compraIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Compra retirada.",
      esquema: respuestaDatos(compraTiendanubeDto),
    },
    errores: [ERRORES.COMPRA_SIN_RETIRO, ERRORES.RETIRO_NO_DISPONIBLE],
  },
  {
    metodo: "post",
    ruta: "/compras/:id/reintentar",
    resumen: "Reintentar una compra con problema",
    descripcion:
      "Lee de nuevo la compra en Tiendanube y la procesa, una vez resuelto su motivo. Si el problema persiste, la compra " +
      "sigue con problema, con el motivo actualizado.",
    permiso: ["ventas:registrar", "parametros:editar"],
    params: compraIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Compra procesada.",
      esquema: respuestaDatos(compraTiendanubeDto),
    },
    errores: [
      ...ERRORES_DE_TIENDANUBE,
      ERRORES.COMPRA_SIN_PROBLEMA,
      ERRORES.COMPRA_INEXISTENTE,
    ],
  },
  {
    metodo: "get",
    ruta: "/compras/:id/para-completar",
    resumen: "Obtener una compra con problema para completarla",
    descripcion:
      "Lee de nuevo la compra en Tiendanube y propone la variante de cada producto: la vinculada o, si no lo está, la que " +
      "tiene el mismo SKU. Solo para una compra con problema que no tiene venta.",
    permiso: "ventas:editar",
    params: compraIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Compra con lo que se propone para completarla.",
      esquema: respuestaDatos(compraParaCompletarDto),
    },
    errores: [
      ...ERRORES_DE_TIENDANUBE,
      ERRORES.COMPRA_SIN_PROBLEMA,
      ERRORES.COMPRA_CON_VENTA,
      ERRORES.COMPRA_INEXISTENTE,
    ],
  },
  {
    metodo: "post",
    ruta: "/compras/:id/completar",
    resumen: "Completar una compra con problema",
    descripcion:
      "Registra la compra como venta con las variantes, el comprador y la entrega indicados, y con su pago si Tiendanube " +
      "ya lo informó. El importe cobrado por la tienda no se modifica y las variantes se eligen solo para esa compra. Si " +
      "el stock no alcanza para registrar el pago, la venta queda pendiente y la compra sigue con problema.",
    permiso: "ventas:editar",
    params: compraIdParamsSchema,
    body: compraCompletarSchema,
    respuesta: {
      status: 200,
      descripcion: "Compra registrada como venta.",
      esquema: respuestaDatos(compraTiendanubeDto),
    },
    errores: [
      ...ERRORES_DE_TIENDANUBE,
      ERRORES.COMPRA_SIN_PROBLEMA,
      ERRORES.COMPRA_CON_VENTA,
      ERRORES.COMPRA_INEXISTENTE,
      ERRORES.COMPRA_MODIFICADA,
      ERRORES.COMPRA_TOTAL_NO_COINCIDE,
      ERRORES.COMPRA_SIN_ENTREGA,
      ERRORES_VENTAS.VARIANTE_INACTIVA,
      ERRORES_VENTAS.VARIANTE_SERVICIO,
    ],
  },
  {
    metodo: "post",
    ruta: "/compras/:id/descartar",
    resumen: "Descartar una compra con problema",
    descripcion:
      "La compra no se registra como venta y su venta pendiente se cancela. La compra se conserva en Tiendanube, donde " +
      "debe cancelarse y reintegrarse el pago. Acción irreversible.",
    permiso: "ventas:cancelar",
    params: compraIdParamsSchema,
    respuesta: {
      status: 200,
      descripcion: "Compra descartada.",
      esquema: respuestaDatos(compraTiendanubeDto),
    },
    errores: [ERRORES.COMPRA_SIN_PROBLEMA],
  },
];

/** Retorno de la autorización: público, porque lo abre el navegador al volver de Tiendanube. */
export const tiendanubeRetornoRouter = Router();

tiendanubeRetornoRouter.get(
  "/",
  validar({ query: retornoQuerySchema }),
  controller.retorno,
);

export const tiendanubeRetornoOpenApi: DocRuta[] = [
  {
    metodo: "get",
    ruta: "/",
    resumen: "Completar la vinculación de la tienda online",
    descripcion:
      "Dirección de redirección de la aplicación de Tiendanube. Valida el `state`, canjea el código por la credencial " +
      "de la tienda y redirige a la configuración de Integraciones › Tiendanube con `vinculacion` igual a `exitosa`, `vencida`, `rechazada` " +
      "o `no-disponible`.",
    publica: true,
    query: retornoQuerySchema,
    respuesta: {
      status: 302,
      descripcion: "Redirección a la configuración de la integración.",
    },
  },
];
