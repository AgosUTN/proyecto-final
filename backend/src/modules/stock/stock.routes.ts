import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './stock.controller';
import { movimientoStockFilaDto, stockDetalleDto, stockFilaDto, stockResumenDto } from './stock.dto';
import { ERRORES } from './stock.errors';
import { ajusteStockSchema, movimientoPaginaSchema, stockPaginaSchema } from './stock.schemas';

export const stockRouter = Router();

// Las rutas fijas van antes de `/:id`, que es el id de la variante
// La venta en mostrador busca las variantes con su precio y su stock (CUU1.1)
stockRouter.get(
  '/',
  requirePermission(
    'stock:leer',
    'ventas:registrar',
    'ventas:editar',
    'mayoristas:administrar',
    'descuentos:editar',
  ),
  validar({ query: stockPaginaSchema }),
  controller.listar,
);
stockRouter.get('/resumen', requirePermission('stock:leer'), controller.resumen);
stockRouter.get(
  '/movimientos',
  requirePermission('stock:leer'),
  validar({ query: movimientoPaginaSchema }),
  controller.movimientos,
);
stockRouter.get('/:id', requirePermission('stock:leer'), validar({ params: idParamsSchema }), controller.obtener);
stockRouter.post(
  '/:id/ajustar',
  requirePermission('stock:ajustar'),
  validar({ params: idParamsSchema, body: ajusteStockSchema }),
  controller.ajustar,
);

export const stockOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar el stock por variante',
    descripcion:
      'Una fila por variante de un bien, activas e inactivas salvo que se filtre por `activo`; los servicios no tienen ' +
      'stock y no figuran. Búsqueda (`q`) por nombre o ' +
      'código interno del producto y por SKU. `nivel=SIN_STOCK`: variantes sin unidades; `nivel=BAJO`: variantes con ' +
      'unidades cuyo producto suma menos que su stock mínimo. Reservada y pendiente se calculan con los pedidos y las ' +
      'órdenes de compra (RNS-MOV-07).',
    permiso: ['stock:leer', 'ventas:registrar', 'ventas:editar', 'mayoristas:administrar', 'descuentos:editar'],
    query: stockPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de stock por variante.', esquema: respuestaPagina(stockFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/resumen',
    resumen: 'Resumir el stock',
    descripcion: 'Cantidad de variantes y de productos, variantes sin stock y variantes con su producto bajo el mínimo.',
    permiso: 'stock:leer',
    respuesta: { status: 200, descripcion: 'Resumen del stock.', esquema: respuestaDatos(stockResumenDto) },
  },
  {
    metodo: 'get',
    ruta: '/movimientos',
    resumen: 'Listar los movimientos de stock',
    descripcion:
      'Historial inmutable de movimientos (RNS-MOV-04), del más reciente al más antiguo salvo otra dirección. Filtros ' +
      'por variante, tipo, usuario, venta que los originó y rango de fechas (`desde` inclusive, `hasta` exclusivo, ' +
      'ISO 8601 con zona horaria); búsqueda (`q`) en el motivo, el SKU y el nombre del producto.',
    permiso: 'stock:leer',
    query: movimientoPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de movimientos de stock.',
      esquema: respuestaPagina(movimientoStockFilaDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener el stock de una variante',
    descripcion:
      '`id` es el de la variante. Incluye el precio de venta vigente del producto (CUU1.1) y sus últimos 10 movimientos. ' +
      'La variante de un servicio no tiene stock y responde 404.',
    permiso: 'stock:leer',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Stock de la variante.', esquema: respuestaDatos(stockDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/ajustar',
    resumen: 'Registrar un ajuste manual de stock',
    descripcion:
      'CUU9.5. `modo=DIFERENCIA`: en el ajuste de inventario, la cantidad a sumar o restar (nunca 0); en la pérdida, ' +
      'las unidades perdidas, que se descuentan. `modo=CONTEO`: la cantidad contada en el depósito; el sistema ' +
      'calcula la diferencia con el stock registrado. El motivo es obligatorio (RNS-MOV-03) y el stock nunca queda ' +
      'negativo (RNS-MOV-02).',
    permiso: 'stock:ajustar',
    params: idParamsSchema,
    body: ajusteStockSchema,
    respuesta: { status: 200, descripcion: 'Stock de la variante actualizado.', esquema: respuestaDatos(stockDetalleDto) },
    errores: [ERRORES.NEGATIVO, ERRORES.SIN_DIFERENCIA],
  },
];
