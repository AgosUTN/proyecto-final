import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { ERRORES_GENERALES } from '../../shared/http/api-error';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { bajaDto, respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './usuarios.controller';
import { usuarioDetalleDto, usuarioFilaDto } from './usuarios.dto';
import { ERRORES } from './usuarios.errors';
import {
  restablecerContrasenaSchema,
  usuarioAltaSchema,
  usuarioEdicionSchema,
  usuarioPaginaSchema,
} from './usuarios.schemas';

export const usuariosRouter = Router();

usuariosRouter.get(
  '/',
  requirePermission('usuarios:administrar'),
  validar({ query: usuarioPaginaSchema }),
  controller.listar,
);
usuariosRouter.get(
  '/:id',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
usuariosRouter.post(
  '/',
  requirePermission('usuarios:administrar'),
  validar({ body: usuarioAltaSchema }),
  controller.crear,
);
usuariosRouter.put(
  '/:id',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema, body: usuarioEdicionSchema }),
  controller.actualizar,
);
usuariosRouter.delete(
  '/:id',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema }),
  controller.eliminar,
);
usuariosRouter.post(
  '/:id/reactivar',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema }),
  controller.reactivar,
);
usuariosRouter.post(
  '/:id/restablecer-contrasena',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema, body: restablecerContrasenaSchema }),
  controller.restablecerContrasena,
);
usuariosRouter.post(
  '/:id/desactivar-autenticador',
  requirePermission('usuarios:administrar'),
  validar({ params: idParamsSchema }),
  controller.desactivarAutenticador,
);

export const usuariosOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar usuarios',
    descripcion:
      'Búsqueda por nombre de usuario o correo electrónico (`q`) y filtro por rol (`rolId`). Los usuarios inactivos ' +
      'se omiten salvo con `incluirInactivos=true`.',
    permiso: 'usuarios:administrar',
    query: usuarioPaginaSchema,
    respuesta: { status: 200, descripcion: 'Página de usuarios.', esquema: respuestaPagina(usuarioFilaDto) },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un usuario',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Detalle del usuario.', esquema: respuestaDatos(usuarioDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Crear un usuario',
    descripcion:
      'Alta de un empleado con la contraseña inicial que define el administrador. El nombre de usuario y el correo ' +
      'electrónico son únicos (RNS-USU-03). El rol tiene que existir y estar activo.',
    permiso: 'usuarios:administrar',
    body: usuarioAltaSchema,
    respuesta: { status: 201, descripcion: 'Usuario creado.', esquema: respuestaDatos(usuarioDetalleDto) },
    errores: [
      ERRORES.NOMBRE_USUARIO_DUPLICADO,
      ERRORES.EMAIL_DUPLICADO,
      ERRORES.ROL_INACTIVO,
      ERRORES_GENERALES.NO_ENCONTRADO,
    ],
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un usuario',
    descripcion:
      'Recibe el formulario completo, sin la contraseña. Un rol nuevo tiene que estar activo. El cambio de rol no ' +
      'puede dejar al sistema sin usuarios activos con permiso para administrar usuarios.',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    body: usuarioEdicionSchema,
    respuesta: { status: 200, descripcion: 'Usuario actualizado.', esquema: respuestaDatos(usuarioDetalleDto) },
    errores: [
      ERRORES.NOMBRE_USUARIO_DUPLICADO,
      ERRORES.EMAIL_DUPLICADO,
      ERRORES.ROL_INACTIVO,
      ERRORES.ULTIMO_ADMINISTRADOR,
    ],
  },
  {
    metodo: 'delete',
    ruta: '/:id',
    resumen: 'Eliminar un usuario',
    descripcion:
      'Baja lógica si el usuario inició sesión alguna vez; baja física si nunca lo hizo. Un usuario no puede ' +
      'eliminar su propia cuenta ni la del último usuario activo con permiso para administrar usuarios.',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Tipo de baja aplicada.', esquema: respuestaDatos(bajaDto) },
    errores: [ERRORES.PROPIO, ERRORES.ULTIMO_ADMINISTRADOR],
  },
  {
    metodo: 'post',
    ruta: '/:id/reactivar',
    resumen: 'Reactivar un usuario',
    descripcion: 'Vuelve a activar un usuario dado de baja lógica. Su rol tiene que estar activo.',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Usuario activo.', esquema: respuestaDatos(usuarioDetalleDto) },
    errores: [ERRORES.ROL_INACTIVO],
  },
  {
    metodo: 'post',
    ruta: '/:id/restablecer-contrasena',
    resumen: 'Restablecer la contraseña de un usuario',
    descripcion:
      'El administrador define una nueva contraseña, de 8 a 72 caracteres (RNS-USU-03). Las sesiones que el usuario ' +
      'tenía iniciadas dejan de ser válidas.',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    body: restablecerContrasenaSchema,
    respuesta: { status: 200, descripcion: 'Contraseña restablecida.', esquema: respuestaDatos(usuarioDetalleDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/desactivar-autenticador',
    resumen: 'Desactivar la verificación en dos pasos de un usuario',
    descripcion:
      'Para un usuario que perdió el teléfono y no accede a su correo electrónico. Elimina la clave registrada: el ' +
      'usuario vuelve a iniciar sesión solo con su contraseña y puede activar la verificación otra vez desde su perfil.',
    permiso: 'usuarios:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Verificación desactivada.', esquema: respuestaDatos(usuarioDetalleDto) },
    errores: [ERRORES.AUTENTICADOR_NO_ACTIVO],
  },
];
