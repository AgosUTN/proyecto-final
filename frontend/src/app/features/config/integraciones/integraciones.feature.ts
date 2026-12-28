import { FeatureDef } from '@core/navigation/feature.types';

/** Configuración › Integraciones: la aplicación, la vinculación y la sincronización de cada servicio externo. */
export const integracionesFeature: FeatureDef = {
  ruta: 'config/integraciones',
  rutas: () => import('./integraciones.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/config/integraciones',
      etiqueta: 'Integraciones',
      grupo: 'Configuración',
      permiso: 'parametros:editar',
      orden: 50,
    },
  ],
};

/**
 * Catálogo › Tienda online: los productos publicados en Tiendanube. Comparte la carpeta con Integraciones porque usa
 * su API y sus componentes.
 */
export const tiendaOnlineFeature: FeatureDef = {
  ruta: 'catalogo/tienda-online',
  rutas: () => import('./tienda-online.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/catalogo/tienda-online',
      etiqueta: 'Tienda online',
      grupo: 'Catálogo',
      permiso: ['productos:editar', 'parametros:editar'],
      orden: 40,
    },
  ],
};
