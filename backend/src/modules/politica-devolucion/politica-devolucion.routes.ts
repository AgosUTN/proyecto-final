import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { validar } from '../../shared/http/validar';
import { respuestaDatos } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './politica-devolucion.controller';
import { politicaDevolucionDetalleDto } from './politica-devolucion.dto';
import { politicaDevolucionConsultaSchema, politicaDevolucionEdicionSchema } from './politica-devolucion.schemas';

export const politicaDevolucionRouter = Router();

politicaDevolucionRouter.get(
  '/',
  requirePermission('parametros:editar'),
  validar({ query: politicaDevolucionConsultaSchema }),
  controller.obtener,
);
politicaDevolucionRouter.put(
  '/',
  requirePermission('parametros:editar'),
  validar({ body: politicaDevolucionEdicionSchema }),
  controller.actualizar,
);

export const politicaDevolucionOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Obtener la política de devolución',
    descripcion: 'Registro único, creado al arrancar.',
    permiso: 'parametros:editar',
    query: politicaDevolucionConsultaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Política de devolución vigente.',
      esquema: respuestaDatos(politicaDevolucionDetalleDto),
    },
  },
  {
    metodo: 'put',
    ruta: '/',
    resumen: 'Editar la política de devolución',
    descripcion:
      'Define los días en los que se acepta una devolución sin motivo: en las ventas en el local, de 0 a 365; en las ' +
      'ventas a distancia, de 10 a 365 desde la entrega (Ley 24.240, artículo 34).',
    permiso: 'parametros:editar',
    body: politicaDevolucionEdicionSchema,
    respuesta: {
      status: 200,
      descripcion: 'Política de devolución actualizada.',
      esquema: respuestaDatos(politicaDevolucionDetalleDto),
    },
  },
];
