import type { DefinicionError } from '../../shared/http/api-error';

export const ERRORES = {
  CODIGO_DUPLICADO: {
    status: 409,
    code: 'PRODUCTO_CODIGO_DUPLICADO',
    mensaje: 'Ya existe un producto con ese código interno.',
  },
  CATEGORIA_NO_HOJA: {
    status: 409,
    code: 'PRODUCTO_CATEGORIA_NO_HOJA',
    mensaje: 'La categoría tiene subcategorías y no puede asignarse a un producto. Debe elegirse una categoría sin subcategorías.',
  },
  CATEGORIA_INACTIVA: {
    status: 409,
    code: 'PRODUCTO_CATEGORIA_INACTIVA',
    mensaje: 'La categoría está inactiva y no puede asignarse a un producto.',
  },
  PROVEEDOR_INACTIVO: {
    status: 409,
    code: 'PRODUCTO_PROVEEDOR_INACTIVO',
    mensaje: 'Uno de los proveedores está inactivo y no puede asignarse a un producto.',
  },
  VARIANTE_DUPLICADA: {
    status: 409,
    code: 'PRODUCTO_VARIANTE_DUPLICADA',
    mensaje: 'Otra variante del producto tiene la misma combinación de color, material y tamaño.',
  },
  SKU_DUPLICADO: {
    status: 409,
    code: 'PRODUCTO_SKU_DUPLICADO',
    mensaje: 'El SKU generado para la variante ya existe. Deben diferenciarse sus atributos.',
  },
  TAMANIO_SIN_CAPACIDAD: {
    status: 409,
    code: 'PRODUCTO_TAMANIO_SIN_CAPACIDAD',
    mensaje: 'El tamaño debe indicar la capacidad con un número, porque el producto mide su tamaño por capacidad.',
  },
  VARIANTE_PRINCIPAL: {
    status: 409,
    code: 'PRODUCTO_VARIANTE_PRINCIPAL',
    mensaje: 'La variante principal no puede eliminarse.',
  },
  VIGENCIA_DUPLICADA: {
    status: 409,
    code: 'PRODUCTO_VIGENCIA_DUPLICADA',
    mensaje: 'Ya existe un registro con esa fecha de vigencia.',
  },
  SIN_FOTO_PRINCIPAL: {
    status: 409,
    code: 'PRODUCTO_SIN_FOTO_PRINCIPAL',
    mensaje: 'El producto no puede activarse: la variante principal debe tener al menos una foto.',
  },
  FOTO_FORMATO: {
    status: 400,
    code: 'PRODUCTO_FOTO_FORMATO',
    mensaje: 'La foto debe ser una imagen JPG, PNG o WebP.',
  },
  FOTOS_LIMITE: {
    status: 409,
    code: 'PRODUCTO_FOTOS_LIMITE',
    mensaje: 'La variante alcanzó el máximo de 10 fotos.',
  },
  ORDEN_FOTOS: {
    status: 409,
    code: 'PRODUCTO_ORDEN_FOTOS',
    mensaje: 'El orden indicado debe incluir todas las fotos de la variante, sin repetirlas.',
  },
  SERVICIO_SIN_STOCK: {
    status: 409,
    code: 'PRODUCTO_SERVICIO_SIN_STOCK',
    mensaje: 'Un servicio no tiene stock mínimo, peso ni tamaño por capacidad.',
  },
  SERVICIO_VARIANTE_UNICA: {
    status: 409,
    code: 'PRODUCTO_SERVICIO_VARIANTE_UNICA',
    mensaje: 'Un servicio tiene una sola variante, sin color, material, tamaño ni medidas.',
  },
  SERVICIO_SIN_PRECIO: {
    status: 409,
    code: 'PRODUCTO_SERVICIO_SIN_PRECIO',
    mensaje: 'Un servicio no tiene precio de venta y solo admite el registro de costos.',
  },
} as const satisfies Record<string, DefinicionError>;
