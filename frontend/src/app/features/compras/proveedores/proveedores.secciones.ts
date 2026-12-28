import { OpcionPestana } from '@shared/ui';

export type SeccionProveedores = 'proveedores' | 'condiciones';

/**
 * Pestañas de la pantalla de proveedores, cada una con su ruta y su permiso. Se muestran solo a quien tiene los dos
 * permisos; con uno solo, la pantalla es la de esa pestaña.
 */
export const SECCIONES_PROVEEDORES: OpcionPestana[] = [
  { id: 'proveedores', etiqueta: 'Proveedores' },
  { id: 'condiciones', etiqueta: 'Condiciones de pago' },
];

/** Ruta de cada pestaña. */
export const RUTA_SECCION_PROVEEDORES: Record<SeccionProveedores, string> = {
  proveedores: '/compras/proveedores',
  condiciones: '/compras/proveedores/condiciones-de-pago',
};
