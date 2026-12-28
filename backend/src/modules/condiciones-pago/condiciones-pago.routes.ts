import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './condiciones-pago.controller';
import { condicionPagoDetalleDto, condicionPagoFilaDto } from './condiciones-pago.dto';
import { ERRORES } from './condiciones-pago.errors';
import {
  condicionPagoAltaSchema,
  condicionPagoEdicionSchema,
  condicionPagoPaginaSchema,
} from './condiciones-pago.schemas';

export const condicionesPagoRouter = Router();

condicionesPagoRouter.get(
  '/',
  requirePermission('compras:gestionar'),
  validar({ query: condicionPagoPaginaSchema }),
  controller.listar,
);
condicionesPagoRouter.get(
  '/:id',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
condicionesPagoRouter.post(
  '/',
  requirePermission('compras:gestionar'),
  validar({ body: condicionPagoAltaSchema }),
  controller.crear,
);
condicionesPagoRouter.put(
  '/:id',
  requirePermission('compras:gestionar'),
  validar({ params: idParamsSchema, body: condicionPagoEdicionSchema }),
  controller.actualizar,
);

const REGLAS =
  'Cuotas de 1 a 36 y días hasta la primera cuota de 0 a 365. Los días entre cuotas van de 1 a 365 con más de una ' +
  'cuota y valen 0 con una sola; si no se cumple, `diasEntreCuotas` responde `FUERA_DE_RANGO`. El nombre es único, ' +
  'sin distinguir mayúsculas ni tildes.';

export const condicionesPagoOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar las condiciones de pago',
    descripcion:
      'Búsqueda por nombre (`q`). Las condiciones inactivas se omiten salvo con `incluirInactivos=true`. «Contado» ' +
      'se crea al arrancar.',
    permiso: 'compras:gestionar',
    query: condicionPagoPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de condiciones de pago.',
      esquema: respuestaPagina(condicionPagoFilaDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener una condición de pago',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Detalle de la condición de pago.',
      esquema: respuestaDatos(condicionPagoDetalleDto),
    },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Crear una condición de pago',
    descripcion: REGLAS,
    permiso: 'compras:gestionar',
    body: condicionPagoAltaSchema,
    respuesta: {
      status: 201,
      descripcion: 'Condición de pago creada.',
      esquema: respuestaDatos(condicionPagoDetalleDto),
    },
    errores: [ERRORES.NOMBRE_DUPLICADO],
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar una condición de pago',
    descripcion:
      `Recibe el formulario completo, incluido \`activo\`: la condición no se elimina. ${REGLAS} La edición no ` +
      'afecta a las órdenes ni a las facturas ya registradas, que guardaron sus valores.',
    permiso: 'compras:gestionar',
    params: idParamsSchema,
    body: condicionPagoEdicionSchema,
    respuesta: {
      status: 200,
      descripcion: 'Condición de pago actualizada.',
      esquema: respuestaDatos(condicionPagoDetalleDto),
    },
    errores: [ERRORES.NOMBRE_DUPLICADO],
  },
];
