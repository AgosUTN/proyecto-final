import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './descuentos.controller';
import { descuentoDetalleDto, descuentoFilaDto } from './descuentos.dto';
import { ERRORES } from './descuentos.errors';
import { descuentoAltaSchema, descuentoEdicionSchema, descuentoPaginaSchema } from './descuentos.schemas';

export const descuentosRouter = Router();

descuentosRouter.get(
  '/',
  requirePermission('descuentos:editar'),
  validar({ query: descuentoPaginaSchema }),
  controller.listar,
);
descuentosRouter.get(
  '/:id',
  requirePermission('descuentos:editar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
descuentosRouter.post(
  '/',
  requirePermission('descuentos:editar'),
  validar({ body: descuentoAltaSchema }),
  controller.crear,
);
descuentosRouter.put(
  '/:id',
  requirePermission('descuentos:editar'),
  validar({ params: idParamsSchema, body: descuentoEdicionSchema }),
  controller.actualizar,
);
descuentosRouter.post(
  '/:id/cancelar',
  requirePermission('descuentos:editar'),
  validar({ params: idParamsSchema }),
  controller.cancelar,
);

const REGLAS =
  'El porcentaje va de 0,01 a 100; el importe fijo se descuenta de cada unidad. `aplicableA` exige solo su relación ' +
  '(`categoriaId`, `productoId` o `varianteId`; ninguna en TODA_TIENDA): si falta responde `REQUERIDO` y si sobra, ' +
  '`VALOR_NO_PERMITIDO`. Una categoría alcanza a sus subcategorías. La fecha de fin es igual o posterior a la de inicio ' +
  'y no anterior a hoy. Un producto de tipo servicio no admite descuentos.';

export const descuentosOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar los descuentos',
    descripcion:
      'Búsqueda por nombre (`q`) y filtros por estado y alcance. El estado se deriva de las fechas con el día de hoy ' +
      'en Argentina.',
    permiso: 'descuentos:editar',
    query: descuentoPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de descuentos.', esquema: respuestaPagina(descuentoFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un descuento',
    permiso: 'descuentos:editar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle del descuento.', esquema: respuestaDatos(descuentoDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Crear un descuento',
    descripcion: REGLAS,
    permiso: 'descuentos:editar',
    body: descuentoAltaSchema,
    respuesta: { status: 201, descripcion: 'Descuento creado.', esquema: respuestaDatos(descuentoDetalleDto) },
    errores: [ERRORES.SERVICIO, ERRORES.FECHA_FIN_PASADA],
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un descuento',
    descripcion: `Recibe el formulario completo. ${REGLAS} Un descuento cancelado o finalizado no se edita.`,
    permiso: 'descuentos:editar',
    params: idParamsSchema,
    body: descuentoEdicionSchema,
    respuesta: { status: 200, descripcion: 'Descuento actualizado.', esquema: respuestaDatos(descuentoDetalleDto) },
    errores: [ERRORES.SERVICIO, ERRORES.FECHA_FIN_PASADA, ERRORES.CANCELADO, ERRORES.FINALIZADO],
  },
  {
    metodo: 'post',
    ruta: '/:id/cancelar',
    resumen: 'Cancelar un descuento',
    descripcion:
      'Registra la fecha de cancelación: el descuento deja de regir en el acto. No se revierte. Las ventas ya ' +
      'registradas conservan el descuento que aplicaron.',
    permiso: 'descuentos:editar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Descuento cancelado.', esquema: respuestaDatos(descuentoDetalleDto) },
    errores: [ERRORES.CANCELADO, ERRORES.FINALIZADO],
  },
];
