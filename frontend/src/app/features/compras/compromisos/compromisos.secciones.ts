import { OpcionPestana } from '@shared/ui';

export type SeccionCompromisos = 'compromisos' | 'vencimientos';

/** Pestañas de la feature: cada una es una ruta propia, de modo que el enlace y la recarga conservan la sección. */
export const SECCIONES_COMPROMISOS: OpcionPestana[] = [
  { id: 'compromisos', etiqueta: 'Cuotas a pagar' },
  { id: 'vencimientos', etiqueta: 'Vencimientos' },
];

/** Ruta de cada pestaña. */
export const RUTA_SECCION: Record<SeccionCompromisos, string> = {
  compromisos: '/compras/compromisos',
  vencimientos: '/compras/compromisos/vencimientos',
};
