import { OpcionPestana } from '@shared/ui';

export type SeccionFacturacion = 'comprobantes' | 'pendientes';

/** Pestañas de la feature: cada una es una ruta propia, de modo que el enlace y la recarga conservan la sección. */
export const SECCIONES_FACTURACION: OpcionPestana[] = [
  { id: 'comprobantes', etiqueta: 'Comprobantes emitidos' },
  { id: 'pendientes', etiqueta: 'Pendientes de facturación' },
];

/** Ruta de cada pestaña. */
export const RUTA_SECCION: Record<SeccionFacturacion, string> = {
  comprobantes: '/ventas/facturacion',
  pendientes: '/ventas/facturacion/pendientes',
};
