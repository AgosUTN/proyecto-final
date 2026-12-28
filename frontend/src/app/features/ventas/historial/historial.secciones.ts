import { OpcionPestana } from '@shared/ui';

export type SeccionHistorial = 'ventas' | 'tienda';

/**
 * Pestañas del historial de ventas, cada una con su ruta (mockup 227): todas las ventas registradas y las que
 * ingresaron desde la tienda online, con el estado de su compra en Tiendanube.
 */
export const SECCIONES_HISTORIAL: OpcionPestana[] = [
  { id: 'ventas', etiqueta: 'Ventas registradas' },
  { id: 'tienda', etiqueta: 'Tienda online' },
];

/** Ruta de cada pestaña. */
export const RUTA_SECCION_HISTORIAL: Record<SeccionHistorial, string> = {
  ventas: '/ventas',
  tienda: '/ventas/tienda-online',
};
