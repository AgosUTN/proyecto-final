import { OpcionPestana } from '@shared/ui';

export type SeccionTiendanube = 'productos' | 'compras';

/** Secciones de la integración con Tiendanube: cada una es una ruta propia, de modo que el enlace conserva la sección. */
export const SECCIONES_TIENDANUBE: OpcionPestana[] = [
  { id: 'productos', etiqueta: 'Productos agregados' },
  { id: 'compras', etiqueta: 'Compras de la tienda' },
];

/** Ruta de cada sección. */
export const RUTA_SECCION_TIENDANUBE: Record<SeccionTiendanube, string> = {
  productos: '/config/integraciones/tiendanube',
  compras: '/config/integraciones/tiendanube/compras',
};

/** Una pestaña por servicio externo conectado; hoy, Tiendanube. */
export const PESTANAS_INTEGRACIONES: OpcionPestana[] = [
  { id: 'tiendanube', etiqueta: 'Tiendanube' },
];

/** Frecuencia en texto: «cada minuto», «cada 5 minutos», «cada hora». */
export function textoFrecuencia(minutos: number): string {
  if (minutos === 1) return 'cada minuto';
  if (minutos === 60) return 'cada hora';
  return `cada ${minutos} minutos`;
}

/** Cantidad con su sustantivo en singular o plural: «1 compra», «3 compras». */
export function plural(cantidad: number, singular: string, varios: string): string {
  return `${cantidad.toLocaleString('es-AR')} ${cantidad === 1 ? singular : varios}`;
}
