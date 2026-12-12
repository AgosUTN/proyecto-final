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
} as const satisfies Record<string, DefinicionError>;
