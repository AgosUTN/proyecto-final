import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './recibos.controller';
import { reciboFilaDto } from './recibos.dto';
import { ERRORES } from './recibos.errors';
import { reciboPaginaSchema } from './recibos.schemas';

export const recibosRouter = Router();

recibosRouter.get(
  '/',
  requirePermission('mayoristas:administrar'),
  validar({ query: reciboPaginaSchema }),
  controller.listar,
);
recibosRouter.get(
  '/:id/archivo',
  requirePermission('mayoristas:administrar'),
  validar({ params: idParamsSchema }),
  controller.archivo,
);
recibosRouter.post(
  '/:id/anular',
  requirePermission('mayoristas:administrar'),
  validar({ params: idParamsSchema }),
  controller.anular,
);

export const recibosOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar los cobros a clientes mayoristas',
    descripcion:
      'Cobros de cuotas con su recibo, del más reciente al más antiguo salvo otra dirección. Filtros por cliente ' +
      'mayorista y por venta. Los cobros anteriores a los recibos no figuran.',
    permiso: 'mayoristas:administrar',
    query: reciboPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de recibos.', esquema: respuestaPagina(reciboFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id/archivo',
    resumen: 'Obtener el archivo de un recibo',
    descripcion: 'PDF del recibo en hoja A4, con la letra X. Se genera en cada pedido; el de un recibo anulado lo indica.',
    permiso: 'mayoristas:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Archivo del recibo.', binaria: ['application/pdf'] },
    errores: [ERRORES.ARCHIVO_NO_DISPONIBLE],
  },
  {
    metodo: 'post',
    ruta: '/:id/anular',
    resumen: 'Anular un recibo',
    descripcion:
      'Deja sin efecto el cobro: la cuota vuelve a adeudar su importe. El recibo se conserva con la fecha de su ' +
      'anulación. No se anula el de una venta cancelada ni el de un cobro que una nota de crédito ya reintegró.',
    permiso: 'mayoristas:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Recibo anulado.', esquema: respuestaDatos(reciboFilaDto) },
    errores: [ERRORES.YA_ANULADO, ERRORES.VENTA_CANCELADA, ERRORES.COBRO_REINTEGRADO],
  },
];
