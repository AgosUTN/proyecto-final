import { FeatureDef } from '@core/navigation/feature.types';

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
