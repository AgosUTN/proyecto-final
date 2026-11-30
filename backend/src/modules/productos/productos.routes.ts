import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { bajaDto, respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './productos.controller';
import { accionMasivaDto, productoDetalleDto, productoFilaDto } from './productos.dto';
import { ERRORES } from './productos.errors';
import {
  productoAltaSchema,
  productoCambioCategoriaSchema,
  productoEdicionSchema,
  productoPaginaSchema,
  productoSeleccionSchema,
  registroVigenciaSchema,
} from './productos.schemas';

export const productosRouter = Router();

productosRouter.get('/', requirePermission('productos:leer'), validar({ query: productoPaginaSchema }), controller.listar);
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
    ruta: '/',
    resumen: 'Listar productos',
    descripcion:
      'Búsqueda por nombre o código interno (`q`) y filtros por categoría, proveedor, estado y nivel de stock. Los productos ' +
      'inactivos se omiten salvo con `incluirInactivos=true`. El precio es el vigente y el stock, la suma de sus variantes.',
    permiso: 'productos:leer',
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
      'La categoría debe ser hoja y estar activa; los proveedores, activos.',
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
      'actualizan y se recalcula su SKU; las nuevas se crean con stock en 0; las omitidas se eliminan, salvo la principal.',
    permiso: 'productos:editar',
    params: idParamsSchema,
    body: productoEdicionSchema,
    respuesta: { status: 200, descripcion: 'Producto actualizado.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [...ERRORES_ASIGNACION, ERRORES.VARIANTE_PRINCIPAL],
  },
  {
    metodo: 'delete',
    ruta: '/:id',
    resumen: 'Eliminar un producto',
    descripcion:
      'Baja física, con sus variantes, precios, costos y stock, si ninguna venta, compra ni movimiento de stock lo ' +
      'referencia; baja lógica en caso contrario (modelo de dominio, PRODUCTO).',
    permiso: 'productos:editar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Tipo de baja aplicada.', esquema: respuestaDatos(bajaDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/precios',
    resumen: 'Registrar un precio',
    descripcion:
      'Agrega un precio de venta con su fecha de vigencia, que puede ser futura (CUU9.2). El historial se conserva.',
    permiso: 'precios:editar',
    params: idParamsSchema,
    body: registroVigenciaSchema,
    respuesta: { status: 200, descripcion: 'Producto con su precio vigente.', esquema: respuestaDatos(productoDetalleDto) },
    errores: [ERRORES.VIGENCIA_DUPLICADA],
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
