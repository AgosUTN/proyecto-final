import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './canales-venta.controller';
import { canalVentaDetalleDto, canalVentaFilaDto } from './canales-venta.dto';
import { canalVentaEdicionSchema, canalVentaPaginaSchema } from './canales-venta.schemas';

export const canalesVentaRouter = Router();

canalesVentaRouter.get(
  '/',
  requirePermission('parametros:editar', 'ventas:registrar', 'ventas:editar'),
  validar({ query: canalVentaPaginaSchema }),
  controller.listar,
);
canalesVentaRouter.get(
  '/:id',
  requirePermission('parametros:editar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
canalesVentaRouter.put(
  '/:id',
  requirePermission('parametros:editar'),
  validar({ params: idParamsSchema, body: canalVentaEdicionSchema }),
  controller.actualizar,
);

export const canalesVentaOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar los canales de venta',
    descripcion: 'Catálogo fijo: una fila por canal, creada al arrancar. No tiene alta ni baja.',
    permiso: ['parametros:editar', 'ventas:registrar', 'ventas:editar'],
    query: canalVentaPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de canales de venta.', esquema: respuestaPagina(canalVentaFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un canal de venta',
    permiso: 'parametros:editar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle del canal.', esquema: respuestaDatos(canalVentaDetalleDto) },
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un canal de venta',
    descripcion:
      'Edita la comisión, informativa (RNS-CAN-03), y los indicadores del canal. El nombre es fijo y no se edita.',
    permiso: 'parametros:editar',
    params: idParamsSchema,
    body: canalVentaEdicionSchema,
    respuesta: { status: 200, descripcion: 'Canal actualizado.', esquema: respuestaDatos(canalVentaDetalleDto) },
  },
];
