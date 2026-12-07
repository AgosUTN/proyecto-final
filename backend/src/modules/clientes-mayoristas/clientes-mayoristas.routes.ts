import { Router } from 'express';
import { requirePermission } from '../../shared/auth/require-permission';
import { ERRORES_GENERALES } from '../../shared/http/api-error';
import { idParamsSchema, validar } from '../../shared/http/validar';
import { bajaDto, respuestaDatos, respuestaPagina } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { controller } from './clientes-mayoristas.controller';
import { clienteMayoristaDetalleDto, clienteMayoristaFilaDto, usuarioDisponibleDto } from './clientes-mayoristas.dto';
import { ERRORES } from './clientes-mayoristas.errors';
import {
  clienteMayoristaAltaSchema,
  clienteMayoristaEdicionSchema,
  clienteMayoristaPaginaSchema,
  usuarioDisponiblePaginaSchema,
} from './clientes-mayoristas.schemas';

export const clientesMayoristasRouter = Router();

clientesMayoristasRouter.get(
  '/',
  requirePermission('mayoristas:administrar'),
  validar({ query: clienteMayoristaPaginaSchema }),
  controller.listar,
);
// Antes de `/:id`, para que la ruta no se tome como un identificador. Exige el permiso que da acceso a los usuarios.
clientesMayoristasRouter.get(
  '/usuarios-disponibles',
  requirePermission('usuarios:administrar'),
  validar({ query: usuarioDisponiblePaginaSchema }),
  controller.usuariosDisponibles,
);
clientesMayoristasRouter.get(
  '/:id',
  requirePermission('mayoristas:administrar'),
  validar({ params: idParamsSchema }),
  controller.obtener,
);
clientesMayoristasRouter.post(
  '/',
  requirePermission('mayoristas:administrar'),
  validar({ body: clienteMayoristaAltaSchema }),
  controller.crear,
);
clientesMayoristasRouter.put(
  '/:id',
  requirePermission('mayoristas:administrar'),
  validar({ params: idParamsSchema, body: clienteMayoristaEdicionSchema }),
  controller.actualizar,
);
clientesMayoristasRouter.delete(
  '/:id',
  requirePermission('mayoristas:administrar'),
  validar({ params: idParamsSchema }),
  controller.eliminar,
);
clientesMayoristasRouter.post(
  '/:id/reactivar',
  requirePermission('mayoristas:administrar'),
  validar({ params: idParamsSchema }),
  controller.reactivar,
);

const ERRORES_FORMULARIO = [ERRORES.CUIT_DUPLICADO, ERRORES.USUARIO_NO_DISPONIBLE];

export const clientesMayoristasOpenApi: DocRuta[] = [
  {
    metodo: 'get',
    ruta: '/',
    resumen: 'Listar clientes mayoristas',
    descripcion:
      'Búsqueda por razón social o CUIT, con o sin guiones (`q`), y filtro por la provincia de la dirección de ' +
      'entrega. Los clientes inactivos se omiten salvo con `incluirInactivos=true`.',
    permiso: 'mayoristas:administrar',
    query: clienteMayoristaPaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de clientes mayoristas.',
      esquema: respuestaPagina(clienteMayoristaFilaDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/usuarios-disponibles',
    resumen: 'Listar los usuarios que pueden asociarse con un cliente mayorista',
    descripcion:
      'Usuarios activos que no están asociados con ningún cliente mayorista, activo o inactivo: los que el alta y la ' +
      'edición aceptan como cuenta de acceso. Búsqueda por nombre de usuario o correo electrónico (`q`). El usuario ' +
      'del cliente que se edita no figura, porque ya está asociado; el formulario lo conserva.',
    permiso: 'usuarios:administrar',
    query: usuarioDisponiblePaginaSchema,
    respuesta: {
      status: 200,
      descripcion: 'Página de usuarios disponibles.',
      esquema: respuestaPagina(usuarioDisponibleDto),
    },
  },
  {
    metodo: 'get',
    ruta: '/:id',
    resumen: 'Obtener un cliente mayorista',
    permiso: 'mayoristas:administrar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Detalle del cliente mayorista.',
      esquema: respuestaDatos(clienteMayoristaDetalleDto),
    },
  },
  {
    metodo: 'post',
    ruta: '/',
    resumen: 'Crear un cliente mayorista',
    descripcion:
      'El CUIT se acepta con o sin guiones y se guarda con 11 dígitos. Debe tener un dígito verificador válido y no ' +
      'repetirse entre los clientes mayoristas, activos o inactivos. La condición frente al IVA define la letra de la ' +
      'factura de sus ventas. El límite de crédito viaja con hasta dos decimales. El usuario es opcional; si se ' +
      'indica, debe estar activo y no estar asociado con otro cliente.',
    permiso: 'mayoristas:administrar',
    body: clienteMayoristaAltaSchema,
    respuesta: {
      status: 201,
      descripcion: 'Cliente mayorista creado.',
      esquema: respuestaDatos(clienteMayoristaDetalleDto),
    },
    errores: ERRORES_FORMULARIO,
  },
  {
    metodo: 'put',
    ruta: '/:id',
    resumen: 'Editar un cliente mayorista',
    descripcion:
      'Recibe el formulario completo, con las mismas reglas del alta. El estado se cambia con eliminar y reactivar.',
    permiso: 'mayoristas:administrar',
    params: idParamsSchema,
    body: clienteMayoristaEdicionSchema,
    respuesta: {
      status: 200,
      descripcion: 'Cliente mayorista actualizado.',
      esquema: respuestaDatos(clienteMayoristaDetalleDto),
    },
    errores: ERRORES_FORMULARIO,
  },
  {
    metodo: 'delete',
    ruta: '/:id',
    resumen: 'Eliminar un cliente mayorista',
    descripcion: 'Baja lógica si el cliente tiene ventas; baja física si no.',
    permiso: 'mayoristas:administrar',
    params: idParamsSchema,
    respuesta: { status: 200, descripcion: 'Tipo de baja aplicada.', esquema: respuestaDatos(bajaDto) },
  },
  {
    metodo: 'post',
    ruta: '/:id/reactivar',
    resumen: 'Reactivar un cliente mayorista',
    descripcion: 'Vuelve a activar un cliente dado de baja lógica. Si el cliente ya está activo, no cambia nada.',
    permiso: 'mayoristas:administrar',
    params: idParamsSchema,
    respuesta: {
      status: 200,
      descripcion: 'Cliente mayorista activo.',
      esquema: respuestaDatos(clienteMayoristaDetalleDto),
    },
    errores: [ERRORES_GENERALES.NO_ENCONTRADO],
  },
];
