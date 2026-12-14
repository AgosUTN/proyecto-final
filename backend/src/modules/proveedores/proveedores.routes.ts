import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { ERRORES_GENERALES } from '../../shared/http/api-error';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { bajaDto, respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './proveedores.controller';
import { proveedorDetalleDto, proveedorFilaDto } from './proveedores.dto';
import { ERRORES } from './proveedores.errors';
import { proveedorAltaSchema, proveedorEdicionSchema, proveedorPaginaSchema } from './proveedores.schemas';

export const proveedoresRouter = Router();

proveedoresRouter.get(
  '/',
  requirePermission('proveedores:gestionar', 'productos:leer', 'recepciones:registrar', 'compras:gestionar'),
  validar({ query: proveedorPaginaSchema }),
  controller.listar,
);
proveedoresRouter.get(
  '/:id',
  requirePermission('proveedores:gestionar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
proveedoresRouter.post(
  '/',
  requirePermission('proveedores:gestionar'),
  validar({ body: proveedorAltaSchema }),
  controller.crear,
);
proveedoresRouter.put(
  '/:id',
  requirePermission('proveedores:gestionar'),
  validar({ params: idParamsSchema, body: proveedorEdicionSchema }),
  controller.actualizar,
);
proveedoresRouter.delete(
  '/:id',
  requirePermission('proveedores:gestionar'),
  validar({ params: idParamsSchema }),
  controller.eliminar,
);
proveedoresRouter.post(
  '/:id/reactivar',
  requirePermission('proveedores:gestionar'),
  validar({ params: idParamsSchema }),
  controller.reactivar,
);

export const proveedoresOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar proveedores',
    descripcion:
      'Búsqueda por razón social, correo electrónico o CUIT, con o sin guiones (`q`), y filtro por condición ' +
      'tributaria. Los proveedores inactivos se omiten salvo con `incluirInactivos=true`. Con `productos:leer` se consulta para filtrar productos ' +
      'y asignarles proveedores; con `recepciones:registrar`, para elegir el proveedor de una recepción; con ' +
      '`compras:gestionar`, para el de una factura.',
    permiso: ['proveedores:gestionar', 'productos:leer', 'recepciones:registrar', 'compras:gestionar'],
    query: proveedorPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de proveedores.', esquema: respuestaPagina(proveedorFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un proveedor',
    permiso: 'proveedores:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle del proveedor.', esquema: respuestaDatos(proveedorDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Crear un proveedor',
    descripcion:
      'El CUIT se acepta con o sin guiones y se guarda con 11 dígitos. Un formato o un dígito verificador incorrectos ' +
      'responden `VALIDACION`; el CUIT no se repite entre los proveedores, activos o inactivos. Los métodos de pago ' +
      'son uno o más códigos, sin repetir. El monto mínimo de compra viaja con hasta dos decimales. La tasa de mora ' +
      'anual es un porcentaje de 0 a 100 con hasta dos decimales. La condición de pago habitual es opcional (`null`) ' +
      'y, si se indica, debe existir y estar activa.',
    permiso: 'proveedores:gestionar',
    body: proveedorAltaSchema,
    respuesta: { status: 201, descripcion: 'Proveedor creado.', esquema: respuestaDatos(proveedorDetalleDto) },
    errores: [ERRORES.CUIT_DUPLICADO, ERRORES.CONDICION_PAGO_NO_DISPONIBLE],
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un proveedor',
    descripcion:
      'Recibe el formulario completo, con las mismas reglas del alta. Una condición de pago habitual que se ' +
      'desactivó después de asignarla se conserva si no cambia. El estado se cambia con eliminar y reactivar.',
    permiso: 'proveedores:gestionar',
    params: idParamsSchema,
    body: proveedorEdicionSchema,
    respuesta: { status: 200, descripcion: 'Proveedor actualizado.', esquema: respuestaDatos(proveedorDetalleDto) },
    errores: [ERRORES.CUIT_DUPLICADO, ERRORES.CONDICION_PAGO_NO_DISPONIBLE],
  },
  {
    metodo: 'delete',
    ruta: '/:id',
    resumen: 'Eliminar un proveedor',
    descripcion:
      'Baja lógica si el proveedor tiene órdenes de compra o suministra productos; baja física si no. Un proveedor ' +
      'inactivo no recibe nuevas órdenes de compra (RNS-OC-09).',
    permiso: 'proveedores:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Tipo de baja aplicada.', esquema: respuestaDatos(bajaDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/reactivar',
    resumen: 'Reactivar un proveedor',
    descripcion: 'Vuelve a activar un proveedor dado de baja lógica. Si el proveedor ya está activo, no cambia nada.',
    permiso: 'proveedores:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Proveedor activo.', esquema: respuestaDatos(proveedorDetalleDto) },
    errores: [ERRORES_GENERALES.NO_ENCONTRADO],
  },
];
