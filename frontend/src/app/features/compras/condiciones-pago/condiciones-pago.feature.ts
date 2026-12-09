import { FeatureDef } from '@core/navigation/feature.types';

export const condicionesPagoFeature: FeatureDef = {
  ruta: 'compras/condiciones-de-pago',
  rutas: () => import('./condiciones-pago.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/compras/condiciones-de-pago',
      etiqueta: 'Condiciones de pago',
      grupo: 'Compras',
      permiso: 'compras:gestionar',
      orden: 30,
    },
  ],
};
