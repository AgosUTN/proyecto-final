import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { validar } from '../../shared/http/validar';
import { respuestaDatos } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './configuracion-vencimientos.controller';
import { configuracionVencimientosDetalleDto } from './configuracion-vencimientos.dto';
import {
  configuracionVencimientosConsultaSchema,
  configuracionVencimientosEdicionSchema,
} from './configuracion-vencimientos.schemas';

export const configuracionVencimientosRouter = Router();

// La consulta también la necesita la agenda de vencimientos (decisiones de implementación, CONFIGURACION_VENCIMIENTOS)
configuracionVencimientosRouter.get(
  '/',
  requirePermission('parametros:editar', 'compras:gestionar'),
  validar({ query: configuracionVencimientosConsultaSchema }),
  controller.obtener,
);
configuracionVencimientosRouter.put(
  '/',
  requirePermission('parametros:editar'),
  validar({ body: configuracionVencimientosEdicionSchema }),
  controller.actualizar,
);

export const configuracionVencimientosOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Obtener la configuración de los vencimientos',
    descripcion: 'Registro único, creado al arrancar con 7 días. Lo consultan Parámetros y la agenda de vencimientos.',
    permiso: ['parametros:editar', 'compras:gestionar'],
    query: configuracionVencimientosConsultaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Configuración vigente.',
      esquema: respuestaDatos(configuracionVencimientosDetalleDto),
    },
  },
  {
    metodo: 'put',
    ruta: '/',
    resumen: 'Editar la configuración de los vencimientos',
    descripcion:
      'Define con cuántos días de anticipación se avisa el vencimiento de un compromiso de pago, de 0 a 60. Con 0, solo ' +
      'está por vencer lo que vence en el día.',
    permiso: 'parametros:editar',
    body: configuracionVencimientosEdicionSchema,
    respuesta: {
      status: 200,
      descripcion: 'Configuración actualizada.',
      esquema: respuestaDatos(configuracionVencimientosDetalleDto),
    },
  },
];
