import type { EntityClass } from '@mikro-orm/core';
import type { Modulo } from '../shared/http/modulo';
import { Archivo } from './archivos/archivo.entity';
import { authOpenApi, authRouter } from './auth/auth.routes';
import { Categoria } from './categorias/categoria.entity';
import { categoriasOpenApi, categoriasRouter } from './categorias/categorias.routes';
import { ProductoCosto } from './productos/producto-costo.entity';
import { ProductoPrecio } from './productos/producto-precio.entity';
import { ProductoVariante } from './productos/producto-variante.entity';
import { Producto } from './productos/producto.entity';
import { productosOpenApi, productosRouter } from './productos/productos.routes';
import { productosVerificadoresUso } from './productos/productos.uso';
import { VarianteFoto } from './productos/variante-foto.entity';
import { Proveedor } from './proveedores/proveedor.entity';
import { proveedoresOpenApi, proveedoresRouter } from './proveedores/proveedores.routes';
import { Rol } from './roles/rol.entity';
import { rolesOpenApi, rolesRouter } from './roles/roles.routes';
import { StockDisponible } from './stock/stock-disponible.entity';
import { Usuario } from './usuarios/usuario.entity';
import { usuariosOpenApi, usuariosRouter } from './usuarios/usuarios.routes';

/** Módulos de la API: una línea por módulo. `app.ts` los monta bajo `/api`. */
export const MODULOS: Modulo[] = [
  { ruta: '/auth', router: authRouter, openapi: authOpenApi, publico: true },
  { ruta: '/categorias', router: categoriasRouter, openapi: categoriasOpenApi },
  { ruta: '/roles', router: rolesRouter, openapi: rolesOpenApi },
  { ruta: '/usuarios', router: usuariosRouter, openapi: usuariosOpenApi },
  { ruta: '/proveedores', router: proveedoresRouter, openapi: proveedoresOpenApi },
  {
    ruta: '/productos',
    router: productosRouter,
    openapi: productosOpenApi,
    verificadoresUso: productosVerificadoresUso,
  },
];

/** Entidades de MikroORM: una línea por módulo. */
export const ENTIDADES: EntityClass<object>[] = [
  Rol,
  Usuario,
  Categoria,
  Proveedor,
  Producto,
  ProductoVariante,
  ProductoPrecio,
  ProductoCosto,
  VarianteFoto,
  StockDisponible,
  Archivo,
];
