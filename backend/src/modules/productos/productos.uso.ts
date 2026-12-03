import { em } from '../../shared/db/orm';
import type { VerificadorUso } from '../../shared/db/uso';
import { Producto } from './producto.entity';

/**
 * Usos que declara el módulo de productos (convenciones, sección 7.2): una categoría o un proveedor asignados a algún
 * producto están utilizados, y su baja es lógica (RNS-CAT-10; decisiones de implementación, PROVEEDOR, «Baja»).
 */
export const productosVerificadoresUso: VerificadorUso[] = [
  {
    recurso: 'categoria',
    modulo: 'productos',
    enUso: async (id) => (await em().count(Producto, { categoria: id })) > 0,
  },
  {
    recurso: 'proveedor',
    modulo: 'productos',
    enUso: async (id) => (await em().count(Producto, { proveedores: id })) > 0,
  },
];
