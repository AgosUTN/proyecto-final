import { OpcionPestana } from '@shared/ui';

export type SeccionParametros =
  'canales' | 'medios' | 'politica' | 'fiscales' | 'tolerancias' | 'tiendanube';

/** Pestañas de Parámetros: cada una es una ruta propia, de modo que el enlace y la recarga conservan la sección. */
export const SECCIONES_PARAMETROS: OpcionPestana[] = [
  { id: 'canales', etiqueta: 'Canales de venta' },
  { id: 'medios', etiqueta: 'Medios de pago' },
  { id: 'politica', etiqueta: 'Política de devolución' },
  { id: 'fiscales', etiqueta: 'Datos fiscales' },
  { id: 'tolerancias', etiqueta: 'Tolerancias de compra' },
  { id: 'tiendanube', etiqueta: 'Tiendanube' },
];

/** Ruta de cada pestaña. */
export const RUTA_SECCION: Record<SeccionParametros, string> = {
  canales: '/config/parametros',
  medios: '/config/parametros/medios-de-pago',
  politica: '/config/parametros/politica-de-devolucion',
  fiscales: '/config/parametros/datos-fiscales',
  tolerancias: '/config/parametros/tolerancias-de-compra',
  tiendanube: '/config/parametros/tiendanube',
};
