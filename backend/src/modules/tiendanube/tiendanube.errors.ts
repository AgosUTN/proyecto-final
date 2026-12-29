import type { DefinicionError } from "../../shared/http/api-error";

export const ERRORES = {
  APLICACION_NO_CONFIGURADA: {
    status: 409,
    code: "TIENDANUBE_APLICACION_NO_CONFIGURADA",
    mensaje:
      "Los datos de la aplicación de Tiendanube no están configurados. Se configuran desde Configuración › Integraciones › Tiendanube.",
  },
  SECRETO_REQUERIDO: {
    status: 409,
    code: "TIENDANUBE_SECRETO_REQUERIDO",
    mensaje:
      "La clave secreta de la aplicación es obligatoria al configurarla por primera vez o al cambiar su identificador.",
  },
  NO_VINCULADA: {
    status: 409,
    code: "TIENDANUBE_NO_VINCULADA",
    mensaje:
      "La tienda online no está vinculada. La vinculación se realiza desde Configuración › Integraciones › Tiendanube.",
  },
  CREDENCIAL_INVALIDA: {
    status: 409,
    code: "TIENDANUBE_CREDENCIAL_INVALIDA",
    mensaje:
      "Tiendanube no acepta la credencial de la tienda. Es necesario vincularla de nuevo desde Configuración › Integraciones › Tiendanube.",
  },
  RECHAZO: {
    status: 409,
    code: "TIENDANUBE_RECHAZO",
    mensaje: "Tiendanube rechazó la solicitud.",
  },
  NO_DISPONIBLE: {
    status: 503,
    code: "TIENDANUBE_NO_DISPONIBLE",
    mensaje: "Tiendanube no respondió la solicitud. Es posible reintentarla.",
  },
  PRODUCTO_SERVICIO: {
    status: 409,
    code: "TIENDANUBE_PRODUCTO_SERVICIO",
    mensaje: "Un servicio no se publica en la tienda online.",
  },
  PRODUCTO_INACTIVO: {
    status: 409,
    code: "TIENDANUBE_PRODUCTO_INACTIVO",
    mensaje:
      "El producto está inactivo. Para publicarlo es necesario activarlo.",
  },
  SIN_PRECIO: {
    status: 409,
    code: "TIENDANUBE_SIN_PRECIO",
    mensaje: "El producto no tiene un precio de venta vigente mayor que cero.",
  },
  SKU_EXISTENTE: {
    status: 409,
    code: "TIENDANUBE_SKU_EXISTENTE",
    mensaje:
      "La tienda online ya tiene un producto con el SKU de una de las variantes.",
  },
  EN_CURSO: {
    status: 409,
    code: "TIENDANUBE_PUBLICACION_EN_CURSO",
    mensaje:
      "La publicación del producto está en curso. Es posible reintentarla en unos instantes.",
  },
  NO_AGREGADO: {
    status: 409,
    code: "TIENDANUBE_PRODUCTO_NO_AGREGADO",
    mensaje: "El producto no está agregado a la integración con Tiendanube.",
  },
  FRECUENCIA_REQUERIDA: {
    status: 409,
    code: "TIENDANUBE_FRECUENCIA_REQUERIDA",
    mensaje:
      "La frecuencia es obligatoria para activar la sincronización automática.",
  },
  IMPORTAR_DESDE_REQUERIDO: {
    status: 409,
    code: "TIENDANUBE_IMPORTAR_DESDE_REQUERIDO",
    mensaje:
      "La fecha desde la que se importan las compras es obligatoria para activar la importación.",
  },
  IMPORTACION_INACTIVA: {
    status: 409,
    code: "TIENDANUBE_IMPORTACION_INACTIVA",
    mensaje:
      "La importación de las compras de la tienda no está activa. Debe activarse en la configuración de Tiendanube.",
  },
  SIN_PERMISO_COMPRAS: {
    status: 409,
    code: "TIENDANUBE_SIN_PERMISO_COMPRAS",
    mensaje:
      "La tienda se vinculó sin el permiso de lectura de órdenes. Debe agregarse el permiso en la aplicación del portal de socios de Tiendanube y volver a vincularse la tienda.",
  },
  COMPRA_SIN_PROBLEMA: {
    status: 409,
    code: "TIENDANUBE_COMPRA_SIN_PROBLEMA",
    mensaje:
      "La compra no tiene un problema pendiente: solo se reintenta o se descarta una compra con problema.",
  },
  COMPRA_INEXISTENTE: {
    status: 409,
    code: "TIENDANUBE_COMPRA_INEXISTENTE",
    mensaje: "La compra ya no existe en Tiendanube.",
  },
  COMPRA_CON_VENTA: {
    status: 409,
    code: "TIENDANUBE_COMPRA_CON_VENTA",
    mensaje:
      "La compra ya está registrada como venta. El problema se resuelve editando la venta y reintentando la compra.",
  },
  COMPRA_MODIFICADA: {
    status: 409,
    code: "TIENDANUBE_COMPRA_MODIFICADA",
    mensaje:
      "La compra cambió en Tiendanube después de abrirse este formulario. Debe cargarse de nuevo.",
  },
  COMPRA_TOTAL_NO_COINCIDE: {
    status: 409,
    code: "TIENDANUBE_COMPRA_TOTAL_NO_COINCIDE",
    mensaje:
      "El total cobrado por Tiendanube no coincide con los productos y el envío de la compra. La compra debe corregirse en Tiendanube.",
  },
  SIN_PERMISO_ENVIOS: {
    status: 409,
    code: "TIENDANUBE_SIN_PERMISO_ENVIOS",
    mensaje:
      "La tienda se vinculó sin el permiso de escritura de envíos. Debe agregarse el permiso en la aplicación del portal de socios de Tiendanube y volver a vincularse la tienda.",
  },
  SIN_AVISOS_PENDIENTES: {
    status: 409,
    code: "TIENDANUBE_SIN_AVISOS_PENDIENTES",
    mensaje: "La compra no tiene avisos de entrega pendientes de informar a Tiendanube.",
  },
  COMPRA_SIN_RETIRO: {
    status: 409,
    code: "TIENDANUBE_COMPRA_SIN_RETIRO",
    mensaje:
      "La compra se envía a domicilio: su entrega se registra en el pedido, no como retiro en el local.",
  },
  RETIRO_NO_DISPONIBLE: {
    status: 409,
    code: "TIENDANUBE_RETIRO_NO_DISPONIBLE",
    mensaje:
      "Solo una compra pagada, con su venta completada y todavía no retirada, se marca lista para retirar o se registra como retirada.",
  },
  LISTA_PARA_RETIRAR: {
    status: 409,
    code: "TIENDANUBE_LISTA_PARA_RETIRAR",
    mensaje: "La compra ya está lista para retirar.",
  },
  COMPRA_SIN_ENTREGA: {
    status: 409,
    code: "TIENDANUBE_COMPRA_SIN_ENTREGA",
    mensaje:
      "La compra se envía a domicilio: los datos de la entrega son obligatorios.",
  },
} as const satisfies Record<string, DefinicionError>;
