import { OpcionPestana } from '@shared/ui';

export type SeccionRecepciones = 'recepciones' | 'incidencias';

/**
 * Pestañas de la feature, cada una con su ruta. Se muestran a quien resuelve incidencias; sin ese permiso, la pantalla
 * es solo el listado de recepciones.
 */
export const SECCIONES_RECEPCIONES: OpcionPestana[] = [
  { id: 'recepciones', etiqueta: 'Recepciones' },
  { id: 'incidencias', etiqueta: 'Incidencias' },
];

/** Ruta de cada pestaña. */
export const RUTA_SECCION: Record<SeccionRecepciones, string> = {
  recepciones: '/inventario/recepciones',
  incidencias: '/inventario/recepciones/incidencias',
};
