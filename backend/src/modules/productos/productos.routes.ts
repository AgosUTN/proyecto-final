import express, { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { bajaDto, respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './productos.controller';
import { accionMasivaDto, historialDto, productoDetalleDto, productoFilaDto } from './productos.dto';
import { ERRORES } from './productos.errors';
import { FOTO_TAMANIO_MAXIMO, TIPOS_FOTO } from './productos.fotos';
import {
  archivoFotoParamsSchema,
  fotoParamsSchema,
  ordenFotosSchema,
  productoAltaSchema,
  productoCambioCategoriaSchema,
  productoEdicionSchema,
  productoPaginaSchema,
  productoSeleccionSchema,
  registroVigenciaSchema,
  varianteParamsSchema,
} from './productos.schemas';

export const productosRouter = Router();

/**
 * La foto llega como cuerpo binario (`Content-Type: image/jpeg`, `image/png` o `image/webp`), sin dependencias de
 * subida de archivos. El servicio valida el formato real por su contenido.
 */
const cuerpoDeFoto = express.raw({ type: [...TIPOS_FOTO], limit: FOTO_TAMANIO_MAXIMO });

productosRouter.get(
  '/fotos/:fotoId/archivo',
  requirePermission('productos:leer'),
  validar({ params: archivoFotoParamsSchema }),
  controller.archivoDeFoto,
);
productosRouter.get(
  '/:id/historial',
  requirePermission('productos:leer'),
  validar({ params: idParamsSchema }),
  controller.historial,
);
productosRouter.post(
  '/:id/activar',
  requirePermission('productos:editar'),
  validar({ params: idParamsSchema }),
  controller.activar,
);
productosRouter.post(
  '/:id/variantes/:varianteId/fotos',
  requirePermission('productos:editar'),
  cuerpoDeFoto,
  validar({ params: varianteParamsSchema }),
  controller.agregarFoto,
);
productosRouter.put(
  '/:id/variantes/:varianteId/fotos/orden',
  requirePermission('productos:editar'),
  validar({ params: varianteParamsSchema, body: ordenFotosSchema }),
  controller.ordenarFotos,
);
productosRouter.delete(
  '/:id/fotos/:fotoId',
  requirePermission('productos:editar'),
  validar({ params: fotoParamsSchema }),
  controller.eliminarFoto,
);

productosRouter.get('/', requirePermission('productos:leer', 'descuentos:editar'), validar({ query: productoPaginaSchema }), controller.listar);
productosRouter.get('/:id', requirePermission('productos:leer'), validar({ params: idParamsSchema }), controller.obtener);
productosRouter.post('/', requirePermission('productos:editar'), validar({ body: productoAltaSchema }), controller.crear);
productosRouter.post(
  '/cambiar-categoria',
  requirePermission('productos:editar'),
  validar({ body: productoCambioCategoriaSchema }),
  controller.cambiarCategoria,
);
productosRouter.post(
  '/desactivar',
  requirePermission('productos:editar'),
  validar({ body: productoSeleccionSchema }),
  controller.desactivar,
);
productosRouter.put(
  '/:id',
  requirePermission('productos:editar'),
  validar({ params: idParamsSchema, body: productoEdicionSchema }),
  controller.actualizar,
);
productosRouter.delete(
  '/:id',
  requirePermission('productos:editar'),
  validar({ params: idParamsSchema }),
  controller.eliminar,
);
productosRouter.post(
  '/:id/precios',
  requirePermission('precios:editar'),
  validar({ params: idParamsSchema, body: registroVigenciaSchema }),
  controller.registrarPrecio,
);
productosRouter.post(
  '/:id/costos',
  requirePermission('precios:editar'),
  validar({ params: idParamsSchema, body: registroVigenciaSchema }),
  controller.registrarCosto,
);

const ERRORES_ASIGNACION = [
  ERRORES.CATEGORIA_NO_HOJA,
  ERRORES.CATEGORIA_INACTIVA,
  ERRORES.PROVEEDOR_INACTIVO,
  ERRORES.VARIANTE_DUPLICADA,
  ERRORES.SKU_DUPLICADO,
  ERRORES.TAMANIO_SIN_CAPACIDAD,
];

export const productosOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/fotos/:fotoId/archivo',
    resumen: 'Obtener el archivo de una foto',
    descripcion: 'Devuelve la imagen tal como se guardó. Es la `url` de las fotos que el almacenamiento no publica.',
    permiso: 'productos:leer',
    params: archivoFotoParamsSchema,
    respuesta: { status: 200, descripcion: 'Imagen de la foto.', binaria: [...TIPOS_FOTO] },
  },
  {
    metodo: 'get',
    ruta: '/:id/historial',
    resumen: 'Consultar el historial de precios y costos',
    descripcion: 'Todos los registros, del más reciente al más antiguo, con el vigente marcado (RNS-STK-15/18).',
    permiso: 'productos:leer',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Historial del producto.', esquema: respuestaDatos(historialDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/activar',
    resumen: 'Activar un producto',
    descripcion:
      'Activa el producto con todas sus variantes. La variante principal de un bien debe tener al menos una foto ' +
      '(RNS-STK-03); las variantes sin fotos propias usan las de la principal (RNS-STK-05). Un servicio se activa sin ' +
      'fotos.',
    permiso: 'productos:editar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Producto activo.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [ERRORES.SIN_FOTO_PRINCIPAL],
  },
  {
    metodo: 'post',
    ruta: '/:id/variantes/:varianteId/fotos',
    resumen: 'Agregar una foto a una variante',
    descripcion:
      'Recibe la imagen como cuerpo binario, JPG, PNG o WebP, de hasta 5 MB. Se agrega al final del orden; cada ' +
      'variante admite hasta 10 fotos.',
    permiso: 'productos:editar',
    params: varianteParamsSchema,
    cuerpoBinario: [...TIPOS_FOTO],
    respuesta: { status: 201, descripcion: 'Producto con la foto agregada.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [ERRORES.FOTO_FORMATO, ERRORES.FOTOS_LIMITE],
  },
  {
    metodo: 'put',
    ruta: '/:id/variantes/:varianteId/fotos/orden',
    resumen: 'Ordenar las fotos de una variante',
    descripcion: 'Recibe todas las fotos de la variante en el nuevo orden; la primera pasa a ser la de orden 1 (RNS-STK-06).',
    permiso: 'productos:editar',
    params: varianteParamsSchema,
    body: ordenFotosSchema,
    respuesta: { status: 200, descripcion: 'Producto con las fotos ordenadas.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [ERRORES.ORDEN_FOTOS],
  },
  {
    metodo: 'delete',
    ruta: '/:id/fotos/:fotoId',
    resumen: 'Eliminar una foto',
    descripcion:
      'Elimina la foto y su archivo, y reordena las restantes. Si era la última de la variante principal de un producto ' +
      'activo, el producto se desactiva con sus variantes.',
    permiso: 'productos:editar',
    params: fotoParamsSchema,
    respuesta: { status: 200, descripcion: 'Producto sin la foto.', esquema: respuestaDatos(productoDetalleDto) },
  },
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar productos',
    descripcion:
      'Búsqueda por nombre, código interno o SKU de una variante (`q`) y filtros por categoría, proveedor, estado y nivel de stock. Los productos ' +
      'inactivos se omiten salvo con `incluirInactivos=true`. El precio es el vigente y el stock, la suma de sus variantes.',
    permiso: ['productos:leer', 'descuentos:editar'],
    query: productoPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de productos.', esquema: respuestaPagina(productoFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un producto',
    descripcion: 'Incluye sus variantes con su stock, sus proveedores y el precio y el costo vigentes.',
    permiso: 'productos:leer',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle del producto.', esquema: respuestaDatos(productoDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Crear un producto',
    descripcion:
      'Crea el producto inactivo con sus variantes, la primera como principal (RNS-STK-02), su precio y su costo ' +
      'vigentes desde el alta. El SKU de cada variante lo genera el sistema (RNS-STK-11 a 14) y su stock nace en 0. ' +
      'La categoría debe ser hoja y estar activa; los proveedores, activos. Un servicio (`tipo` SERVICIO) no lleva ' +
      'precio, variantes, stock mínimo, peso ni tamaño por capacidad: se crea con una sola variante, cuyo SKU es el ' +
      'código interno, sin stock, y su tolerancia de cantidad vale siempre 0. Con `usaToleranciaBase`, las ' +
      'tolerancias propias llegan en nulo; sin ella, son obligatorias.',
    permiso: 'productos:editar',
    body: productoAltaSchema,
    respuesta: { status: 201, descripcion: 'Producto creado.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [ERRORES.CODIGO_DUPLICADO, ...ERRORES_ASIGNACION],
  },
  {
    metodo: 'post',
    ruta: '/cambiar-categoria',
    resumen: 'Cambiar la categoría de varios productos',
    descripcion:
      'Asigna la misma categoría, hoja y activa, a los productos seleccionados. Si alguno no existe, no cambia ninguno.',
    permiso: 'productos:editar',
    body: productoCambioCategoriaSchema,
    respuesta: { status: 200, descripcion: 'Cantidad de productos que cambiaron.', esquema: respuestaDatos(accionMasivaDto) },
    errores: [ERRORES.CATEGORIA_NO_HOJA, ERRORES.CATEGORIA_INACTIVA],
  },
  {
    metodo: 'post',
    ruta: '/desactivar',
    resumen: 'Desactivar varios productos',
    descripcion:
      'Los productos seleccionados dejan de venderse y publicarse. Si alguno no existe, no cambia ninguno.',
    permiso: 'productos:editar',
    body: productoSeleccionSchema,
    respuesta: { status: 200, descripcion: 'Cantidad de productos desactivados.', esquema: respuestaDatos(accionMasivaDto) },
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un producto',
    descripcion:
      'Recibe el formulario completo, sin el código interno, el precio ni el costo. Las variantes con `id` se ' +
      'actualizan y se recalcula su SKU; las nuevas se crean con stock en 0; las omitidas se eliminan, salvo la principal. ' +
      'El tipo no se edita: un servicio conserva stock mínimo 0, sin peso ni tamaño por capacidad, y una sola variante ' +
      'sin atributos ni medidas.',
    permiso: 'productos:editar',
    params: idParamsSchema,
    body: productoEdicionSchema,
    respuesta: { status: 200, descripcion: 'Producto actualizado.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [
      ...ERRORES_ASIGNACION,
      ERRORES.VARIANTE_PRINCIPAL,
      ERRORES.SERVICIO_SIN_STOCK,
      ERRORES.SERVICIO_VARIANTE_UNICA,
    ],
  },
  {
    metodo: 'delete',
    ruta: '/:id',
    resumen: 'Eliminar un producto',
    descripcion:
      'Baja física, con sus variantes, precios, costos y stock, si ninguna venta, compra ni movimiento de stock lo ' +
      'referencia; baja lógica en caso contrario (decisiones de implementación, PRODUCTO).',
    permiso: 'productos:editar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Tipo de baja aplicada.', esquema: respuestaDatos(bajaDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/precios',
    resumen: 'Registrar un precio',
    descripcion:
      'Agrega un precio de venta con su fecha de vigencia, que puede ser futura (CUU9.2). El historial se conserva. ' +
      'Un servicio no tiene precio de venta.',
    permiso: 'precios:editar',
    params: idParamsSchema,
    body: registroVigenciaSchema,
    respuesta: { status: 200, descripcion: 'Producto con su precio vigente.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [ERRORES.VIGENCIA_DUPLICADA, ERRORES.SERVICIO_SIN_PRECIO],
  },
  {
    metodo: 'post',
    ruta: '/:id/costos',
    resumen: 'Registrar un costo',
    descripcion: 'Agrega un costo con su fecha de vigencia, que puede ser futura (RNS-STK-15/18). El historial se conserva.',
    permiso: 'precios:editar',
    params: idParamsSchema,
    body: registroVigenciaSchema,
    respuesta: { status: 200, descripcion: 'Producto con su costo vigente.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [ERRORES.VIGENCIA_DUPLICADA],
  },
];
