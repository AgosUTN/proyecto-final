import type { EntityClass } from '@mikro-orm/core';
import type { Modulo } from '../shared/http/modulo';
import { authOpenApi, authRouter } from './auth/auth.routes';
import { Categoria } from './categorias/categoria.entity';
import { categoriasOpenApi, categoriasRouter } from './categorias/categorias.routes';
import { Proveedor } from './proveedores/proveedor.entity';
import { proveedoresOpenApi, proveedoresRouter } from './proveedores/proveedores.routes';
import { Rol } from './roles/rol.entity';
import { rolesOpenApi, rolesRouter } from './roles/roles.routes';
import { Usuario } from './usuarios/usuario.entity';
import { usuariosOpenApi, usuariosRouter } from './usuarios/usuarios.routes';

/** Módulos de la API: una línea por módulo. `app.ts` los monta bajo `/api`. */
export const MODULOS: Modulo[] = [
  { ruta: '/auth', router: authRouter, openapi: authOpenApi, publico: true },
  { ruta: '/categorias', router: categoriasRouter, openapi: categoriasOpenApi },
  { ruta: '/roles', router: rolesRouter, openapi: rolesOpenApi },
  { ruta: '/usuarios', router: usuariosRouter, openapi: usuariosOpenApi },
  { ruta: '/proveedores', router: proveedoresRouter, openapi: proveedoresOpenApi },
];

/** Entidades de MikroORM: una línea por módulo. */
export const ENTIDADES: EntityClass<object>[] = [
  Rol,
  Usuario,
  Categoria,
  Proveedor,
];
