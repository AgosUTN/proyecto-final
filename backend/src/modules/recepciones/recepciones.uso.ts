import { em } from '../../shared/db/orm';
import type { VerificadorUso } from '../../shared/db/uso';
import { LineaRecepcion } from './linea-recepcion.entity';
import { RecepcionMercaderia } from './recepcion-mercaderia.entity';

/**
 * Usos que declara el módulo de recepciones (convenciones, sección 7.2): un proveedor con recepciones y una variante o
 * un producto recibidos están utilizados, y su baja es lógica.
 */
export const recepcionesVerificadoresUso: VerificadorUso[] = [
  {
    recurso: 'proveedor',
    modulo: 'recepciones',
    enUso: async (id) => (await em().count(RecepcionMercaderia, { proveedor: id })) > 0,
  },
  {
    recurso: 'variante',
    modulo: 'recepciones',
    enUso: async (id) => (await em().count(LineaRecepcion, { variante: id })) > 0,
  },
  {
    recurso: 'producto',
    modulo: 'recepciones',
    enUso: async (id) => (await em().count(LineaRecepcion, { variante: { producto: id } })) > 0,
  },
];
