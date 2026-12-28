import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './medios-pago.controller';
import { medioPagoDetalleDto, medioPagoFilaDto } from './medios-pago.dto';
import { medioPagoEdicionSchema, medioPagoPaginaSchema } from './medios-pago.schemas';

export const mediosPagoRouter = Router();

mediosPagoRouter.get(
  '/',
  requirePermission('parametros:editar', 'ventas:registrar', 'ventas:editar', 'mayoristas:administrar'),
  validar({ query: medioPagoPaginaSchema }),
  controller.listar,
);
mediosPagoRouter.get(
  '/:id',
  requirePermission('parametros:editar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
mediosPagoRouter.put(
  '/:id',
  requirePermission('parametros:editar'),
  validar({ params: idParamsSchema, body: medioPagoEdicionSchema }),
  controller.actualizar,
);

export const mediosPagoOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar los medios de pago',
    descripcion: 'Catálogo fijo: una fila por medio de pago (RNS-MPG-01), creada al arrancar. No tiene alta ni baja.',
    permiso: ['parametros:editar', 'ventas:registrar', 'ventas:editar', 'mayoristas:administrar'],
    query: medioPagoPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de medios de pago.', esquema: respuestaPagina(medioPagoFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un medio de pago',
    permiso: 'parametros:editar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle del medio de pago.', esquema: respuestaDatos(medioPagoDetalleDto) },
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un medio de pago',
    descripcion:
      'Edita la comisión, informativa (RNS-MPG-02), y si el medio requiere procesamiento. El nombre es fijo y no se edita.',
    permiso: 'parametros:editar',
    params: idParamsSchema,
    body: medioPagoEdicionSchema,
    respuesta: { status: 200, descripcion: 'Medio de pago actualizado.', esquema: respuestaDatos(medioPagoDetalleDto) },
  },
];
