import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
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
  requirePermission('proveedores:gestionar', 'productos:leer'),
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
      'Búsqueda por razón social, CUIT (con o sin guiones) o correo electrónico (`q`) y filtro por condición ' +
      'tributaria. Los proveedores inactivos se omiten salvo con `incluirInactivos=true`. Con `productos:leer` se ' +
      'consulta para filtrar productos y asignarles proveedores.',
    permiso: ['proveedores:gestionar', 'productos:leer'],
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
      'El CUIT se acepta con o sin guiones, debe tener dígito verificador válido y no puede repetirse entre ' +
      'proveedores. El monto mínimo de compra admite hasta dos decimales.',
    permiso: 'proveedores:gestionar',
    body: proveedorAltaSchema,
    respuesta: { status: 201, descripcion: 'Proveedor creado.', esquema: respuestaDatos(proveedorDetalleDto) },
    errores: [ERRORES.CUIT_DUPLICADO],
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un proveedor',
    descripcion: 'Recibe el formulario completo. El CUIT no puede ser el de otro proveedor.',
    permiso: 'proveedores:gestionar',
    params: idParamsSchema,
    body: proveedorEdicionSchema,
    respuesta: { status: 200, descripcion: 'Proveedor actualizado.', esquema: respuestaDatos(proveedorDetalleDto) },
    errores: [ERRORES.CUIT_DUPLICADO],
  },
  {
    metodo: 'delete',
    ruta: '/:id',
    resumen: 'Eliminar un proveedor',
    descripcion:
      'Baja física si ningún producto ni orden de compra lo referencia; baja lógica en caso contrario (modelo de dominio, ' +
      'PROVEEDOR). A un proveedor inactivo no se le emiten órdenes de compra (RNS-OC-09).',
    permiso: 'proveedores:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Tipo de baja aplicada.', esquema: respuestaDatos(bajaDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/reactivar',
    resumen: 'Reactivar un proveedor',
    descripcion: 'Vuelve a activar un proveedor dado de baja lógica. Si ya está activo, no cambia nada.',
    permiso: 'proveedores:gestionar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Proveedor activo.', esquema: respuestaDatos(proveedorDetalleDto) },
  },
];
