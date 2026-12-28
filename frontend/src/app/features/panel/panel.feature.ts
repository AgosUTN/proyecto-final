import { FeatureDef } from '@core/navigation/feature.types';

export const panelFeature: FeatureDef = {
  ruta: 'panel',
  rutas: () => import('./panel.routes').then((m) => m.default),
  nav: [{ ruta: '/panel', etiqueta: 'Inicio', permiso: 'panel:leer', orden: 0 }],
};
