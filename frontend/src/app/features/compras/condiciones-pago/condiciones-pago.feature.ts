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
  fichas: [
    {
      clave: 'condicion-pago',
      entidad: 'Condición de pago',
      permiso: 'compras:gestionar',
      componente: () => import('./pages/condicion-pago-ficha').then((m) => m.default),
    },
  ],
};
