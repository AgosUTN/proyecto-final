import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { validar } from '../../shared/http/validar';
import { respuestaDatos } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './tolerancias-compra.controller';
import { toleranciaCompraDetalleDto } from './tolerancias-compra.dto';
import { toleranciaCompraConsultaSchema, toleranciaCompraEdicionSchema } from './tolerancias-compra.schemas';

export const toleranciasCompraRouter = Router();

// La consulta también la necesita el formulario de producto, que muestra las tolerancias generales (decisiones de
// implementación, TOLERANCIA_COMPRA)
toleranciasCompraRouter.get(
  '/',
  requirePermission('parametros:editar', 'productos:leer'),
  validar({ query: toleranciaCompraConsultaSchema }),
  controller.obtener,
);
toleranciasCompraRouter.put(
  '/',
  requirePermission('parametros:editar'),
  validar({ body: toleranciaCompraEdicionSchema }),
  controller.actualizar,
);

export const toleranciasCompraOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Obtener las tolerancias de compra',
    descripcion:
      'Registro único, creado al arrancar. Lo consultan Parámetros y el formulario de producto, que muestra las ' +
      'tolerancias generales.',
    permiso: ['parametros:editar', 'productos:leer'],
    query: toleranciaCompraConsultaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Tolerancias de compra vigentes.',
      esquema: respuestaDatos(toleranciaCompraDetalleDto),
    },
  },
  {
    metodo: 'put',
    ruta: '/',
    resumen: 'Editar las tolerancias de compra',
    descripcion:
      'Define las tolerancias generales de precio, cantidad y total, de 0 a 100 con hasta dos decimales. Las de precio ' +
      'y cantidad rigen para los productos que usan la tolerancia base.',
    permiso: 'parametros:editar',
    body: toleranciaCompraEdicionSchema,
    respuesta: {
      status: 200,
      descripcion: 'Tolerancias de compra actualizadas.',
      esquema: respuestaDatos(toleranciaCompraDetalleDto),
    },
  },
];
