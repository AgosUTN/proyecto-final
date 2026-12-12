import type { Router } from 'express';
import type { ProveedorDescuentos } from '../db/descuentos';
import type { ManejadorProducto } from '../db/eventos-producto';
import type { ManejadorVenta } from '../db/eventos-venta';
import type { VerificadorUso } from '../db/uso';
import type { DocRuta } from '../openapi/tipos';

/** Registro de un módulo en `modules/index.ts`. */
export interface Modulo {
  /** Ruta base bajo `/api`: `/categorias`. */
  ruta: string;
  router: Router;
  /** Documentación OpenAPI de todas las rutas del router. */
  openapi: DocRuta[];
  /** Si es `true`, no se aplica `autenticar` al montar el módulo (solo `auth`). */
  publico?: boolean;
  /** Maestros de otros módulos que este módulo utiliza: su baja pasa a ser lógica (convenciones, sección 7.2). */
  verificadoresUso?: VerificadorUso[];
  /** Lo que el módulo hace cuando una venta se completa o se cancela (`shared/db/eventos-venta.ts`). */
  manejadoresVenta?: ManejadorVenta[];
  /** Lo que el módulo hace cuando un producto se activa, se desactiva o se elimina (`shared/db/eventos-producto.ts`). */
  manejadoresProducto?: ManejadorProducto[];
  /** Descuentos vigentes de una línea de venta, si el módulo administra las promociones (`shared/db/descuentos.ts`). */
  proveedorDescuentos?: ProveedorDescuentos;
}
