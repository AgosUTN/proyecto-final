import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { ERRORES_GENERALES } from '../../shared/http/api-error';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { bajaDto, respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './roles.controller';
import { rolDetalleDto, rolFilaDto } from './roles.dto';
import { ERRORES } from './roles.errors';
import { rolAltaSchema, rolEdicionSchema, rolPaginaSchema } from './roles.schemas';

export const rolesRouter = Router();

rolesRouter.get('/', requirePermission('usuarios:administrar'), validar({ query: rolPaginaSchema }), controller.listar);
rolesRouter.get(
  '/:id',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
rolesRouter.post('/', requirePermission('usuarios:administrar'), validar({ body: rolAltaSchema }), controller.crear);
rolesRouter.put(
  '/:id',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema, body: rolEdicionSchema }),
  controller.actualizar,
);
rolesRouter.delete(
  '/:id',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema }),
  controller.eliminar,
);
rolesRouter.post(
  '/:id/reactivar',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema }),
  controller.reactivar,
);

export const rolesOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar roles',
    descripcion:
      'Búsqueda por nombre (`q`). Los roles inactivos se omiten salvo con `incluirInactivos=true`. Cada fila informa ' +
      'la cantidad de permisos y de usuarios activos.',
    permiso: 'usuarios:administrar',
    query: rolPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de roles.', esquema: respuestaPagina(rolFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un rol',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle del rol.', esquema: respuestaDatos(rolDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Crear un rol',
    descripcion:
      'Los permisos son códigos del catálogo del sistema; un código desconocido responde `VALOR_NO_PERMITIDO`. El ' +
      'nombre es único entre los roles.',
    permiso: 'usuarios:administrar',
    body: rolAltaSchema,
    respuesta: { status: 201, descripcion: 'Rol creado.', esquema: respuestaDatos(rolDetalleDto) },
    errores: [ERRORES.NOMBRE_DUPLICADO],
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un rol',
    descripcion:
      'Recibe el formulario completo. El último rol activo con `usuarios:administrar` que tenga usuarios activos no ' +
      'puede perder ese permiso.',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    body: rolEdicionSchema,
    respuesta: { status: 200, descripcion: 'Rol actualizado.', esquema: respuestaDatos(rolDetalleDto) },
    errores: [ERRORES.NOMBRE_DUPLICADO, ERRORES.ULTIMO_ADMINISTRADOR],
  },
  {
    metodo: 'delete',
    ruta: '/:id',
    resumen: 'Eliminar un rol',
    descripcion:
      'Sin usuarios, baja física. Solo con usuarios inactivos, baja lógica. Con al menos un usuario activo, la baja ' +
      'se rechaza: primero se reasignan esos usuarios a otro rol.',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Tipo de baja aplicada.', esquema: respuestaDatos(bajaDto) },
    errores: [ERRORES.CON_USUARIOS_ACTIVOS],
  },
  {
    metodo: 'post',
    ruta: '/:id/reactivar',
    resumen: 'Reactivar un rol',
    descripcion: 'Vuelve a activar un rol dado de baja lógica. Si el rol ya está activo, no cambia nada.',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Rol activo.', esquema: respuestaDatos(rolDetalleDto) },
    errores: [ERRORES_GENERALES.NO_ENCONTRADO],
  },
];
