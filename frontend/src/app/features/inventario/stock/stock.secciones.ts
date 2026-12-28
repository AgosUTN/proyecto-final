import { OpcionPestana } from '@shared/ui';

export type SeccionStock = 'stock' | 'movimientos';

/** Pestañas de la feature: cada una es una ruta propia, de modo que el enlace y la recarga conservan la sección. */
export const SECCIONES_STOCK: OpcionPestana[] = [
  { id: 'stock', etiqueta: 'Existencias' },
  { id: 'movimientos', etiqueta: 'Movimientos' },
];

/** Ruta de cada pestaña. */
export const RUTA_SECCION: Record<SeccionStock, string> = {
  stock: '/inventario/stock',
  movimientos: '/inventario/stock/movimientos',
};
