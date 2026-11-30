import { env } from '../../config/env';
import type { Almacen } from './almacen';
import { almacenBaseDeDatos } from './almacen-base-de-datos';

/**
 * Implementaciones disponibles, por el valor de `ALMACENAMIENTO_ARCHIVOS`. Para guardar los archivos en otro lugar
 * (disco, nube) se agrega aquí su implementación de `Almacen` y se cambia la variable de entorno; los módulos que usan
 * este servicio no cambian.
 */
const ALMACENES: Record<typeof env.ALMACENAMIENTO_ARCHIVOS, Almacen> = {
  'base-de-datos': almacenBaseDeDatos,
};

/** Almacenamiento de archivos configurado. Lo usan los módulos que guardan archivos, como las fotos de productos. */
export const archivosService: Almacen = ALMACENES[env.ALMACENAMIENTO_ARCHIVOS];
