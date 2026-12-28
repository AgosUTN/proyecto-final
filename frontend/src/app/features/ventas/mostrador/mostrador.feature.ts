import { FeatureDef } from '@core/navigation/feature.types';

export const mostradorFeature: FeatureDef = {
  ruta: 'ventas/mostrador',
  rutas: () => import('./mostrador.routes').then((m) => m.default),
  grupo: 'Ventas',
  nav: [
    {
      ruta: '/ventas/mostrador',
      etiqueta: 'Mostrador',
      permiso: 'ventas:registrar',
      orden: 10,
    },
  ],
};
