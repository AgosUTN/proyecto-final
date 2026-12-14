import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { validar } from '../../shared/http/validar';
import { respuestaDatos } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './datos-fiscales.controller';
import { datosFiscalesDetalleDto } from './datos-fiscales.dto';
import { datosFiscalesConsultaSchema, datosFiscalesEdicionSchema } from './datos-fiscales.schemas';

export const datosFiscalesRouter = Router();

datosFiscalesRouter.get(
  '/',
  requirePermission('parametros:editar', 'ventas:registrar', 'ventas:editar', 'mayoristas:administrar'),
  validar({ query: datosFiscalesConsultaSchema }),
  controller.obtener,
);
datosFiscalesRouter.put(
  '/',
  requirePermission('parametros:editar'),
  validar({ body: datosFiscalesEdicionSchema }),
  controller.actualizar,
);

export const datosFiscalesOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Obtener los datos fiscales del negocio',
    descripcion:
      'Registro único, creado al arrancar. El CUIT y la razón social se crean vacíos; `completos` indica si ya están ' +
      'informados. Lo consulta también el registro de ventas.',
    permiso: ['parametros:editar', 'ventas:registrar', 'ventas:editar', 'mayoristas:administrar'],
    query: datosFiscalesConsultaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Datos fiscales vigentes.',
      esquema: respuestaDatos(datosFiscalesDetalleDto),
    },
  },
  {
    metodo: 'put',
    ruta: '/',
    resumen: 'Editar los datos fiscales del negocio',
    descripcion:
      'Recibe el formulario completo. El CUIT se acepta con o sin guiones y se guarda con 11 dígitos. Sin importe ' +
      'máximo del ticket, no hay umbral para proponer la factura.',
    permiso: 'parametros:editar',
    body: datosFiscalesEdicionSchema,
    respuesta: {
      status: 200,
      descripcion: 'Datos fiscales actualizados.',
      esquema: respuestaDatos(datosFiscalesDetalleDto),
    },
  },
];
