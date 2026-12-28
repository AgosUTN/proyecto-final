import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './tarifas-envio.controller';
import {
  configuracionEnvioDto,
  propuestaEnvioDto,
  tarifaEnvioDetalleDto,
  tarifaEnvioFilaDto,
} from './tarifas-envio.dto';
import {
  configuracionEnvioEdicionSchema,
  propuestaEnvioQuerySchema,
  tarifaEnvioEdicionSchema,
  tarifaEnvioPaginaSchema,
} from './tarifas-envio.schemas';

export const tarifasEnvioRouter = Router();

// Las rutas fijas van antes de `/:id`
tarifasEnvioRouter.get(
  '/configuracion',
  requirePermission('parametros:editar'),
  validar({}),
  controller.configuracion,
);
tarifasEnvioRouter.put(
  '/configuracion',
  requirePermission('parametros:editar'),
  validar({ body: configuracionEnvioEdicionSchema }),
  controller.actualizarConfiguracion,
);
tarifasEnvioRouter.get(
  '/propuesta',
  requirePermission('ventas:registrar', 'mayoristas:administrar'),
  validar({ query: propuestaEnvioQuerySchema }),
  controller.propuesta,
);
tarifasEnvioRouter.get(
  '/',
  requirePermission('parametros:editar'),
  validar({ query: tarifaEnvioPaginaSchema }),
  controller.listar,
);
tarifasEnvioRouter.get(
  '/:id',
  requirePermission('parametros:editar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
tarifasEnvioRouter.put(
  '/:id',
  requirePermission('parametros:editar'),
  validar({ params: idParamsSchema, body: tarifaEnvioEdicionSchema }),
  controller.actualizar,
);

export const tarifasEnvioOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/configuracion',
    resumen: 'Obtener la configuración de los envíos',
    descripcion: 'Registro único, creado vacío al arrancar: el monto mínimo para el envío gratuito (RNS-VENTA-15).',
    permiso: 'parametros:editar',
    respuesta: { status: 200, descripcion: 'Configuración vigente.', esquema: respuestaDatos(configuracionEnvioDto) },
  },
  {
    metodo: 'put',
    ruta: '/configuracion',
    resumen: 'Editar la configuración de los envíos',
    permiso: 'parametros:editar',
    body: configuracionEnvioEdicionSchema,
    respuesta: { status: 200, descripcion: 'Configuración actualizada.', esquema: respuestaDatos(configuracionEnvioDto) },
  },
  {
    metodo: 'get',
    ruta: '/propuesta',
    resumen: 'Proponer el envío de una venta',
    descripcion:
      'Importe del envío a una provincia según su tarifa, o 0 si el total sin el envío alcanza el mínimo para el envío ' +
      'gratuito, y la entrega estimada. Lo usan la venta por redes sociales y la venta mayorista, que lo pueden cambiar.',
    permiso: ['ventas:registrar', 'mayoristas:administrar'],
    query: propuestaEnvioQuerySchema,
    respuesta: { status: 200, descripcion: 'Envío propuesto.', esquema: respuestaDatos(propuestaEnvioDto) },
  },
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar las tarifas de envío',
    descripcion: 'Catálogo fijo: una tarifa por provincia, creada al arrancar. No tiene alta ni baja.',
    permiso: 'parametros:editar',
    query: tarifaEnvioPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de tarifas.', esquema: respuestaPagina(tarifaEnvioFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener una tarifa de envío',
    permiso: 'parametros:editar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle de la tarifa.', esquema: respuestaDatos(tarifaEnvioDetalleDto) },
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar una tarifa de envío',
    descripcion: 'Edita el importe y los días de entrega. La provincia es fija y no se edita.',
    permiso: 'parametros:editar',
    params: idParamsSchema,
    body: tarifaEnvioEdicionSchema,
    respuesta: { status: 200, descripcion: 'Tarifa actualizada.', esquema: respuestaDatos(tarifaEnvioDetalleDto) },
  },
];
