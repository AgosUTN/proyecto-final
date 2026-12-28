import { em } from '../../shared/db/orm';
import type { VerificadorUso } from '../../shared/db/uso';
import { ComprobanteProveedor } from './comprobante-proveedor.entity';
import { LineaComprobanteProveedor } from './linea-comprobante-proveedor.entity';

/**
 * Usos que declara el módulo de comprobantes de proveedor (convenciones, sección 7.2): un proveedor con comprobantes,
 * también los anulados, y una variante o un producto facturados están utilizados, y su baja es lógica.
 */
export const comprobantesProveedorVerificadoresUso: VerificadorUso[] = [
  {
    recurso: 'proveedor',
    modulo: 'comprobantes-proveedor',
    enUso: async (id) => (await em().count(ComprobanteProveedor, { proveedor: id })) > 0,
  },
  {
    recurso: 'variante',
    modulo: 'comprobantes-proveedor',
    enUso: async (id) => (await em().count(LineaComprobanteProveedor, { variante: id })) > 0,
  },
  {
    recurso: 'producto',
    modulo: 'comprobantes-proveedor',
    enUso: async (id) => (await em().count(LineaComprobanteProveedor, { variante: { producto: id } })) > 0,
  },
];
