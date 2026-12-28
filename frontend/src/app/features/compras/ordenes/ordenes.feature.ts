import { FeatureDef } from '@core/navigation/feature.types';

export const ordenesFeature: FeatureDef = {
  ruta: 'compras/ordenes',
  rutas: () => import('./ordenes.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/compras/ordenes',
      etiqueta: 'Órdenes de compra',
      grupo: 'Compras',
      permiso: 'compras:gestionar',
      orden: 10,
    },
  ],
  fichas: [
    {
      clave: 'orden-compra',
      entidad: 'Orden de compra',
      permiso: 'compras:gestionar',
      componente: () => import('./pages/orden-compra-form-page').then((m) => m.default),
    },
  ],
};
