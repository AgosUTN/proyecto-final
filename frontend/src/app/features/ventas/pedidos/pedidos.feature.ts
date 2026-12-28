import { FeatureDef } from '@core/navigation/feature.types';

export const pedidosFeature: FeatureDef = {
  ruta: 'ventas/pedidos',
  rutas: () => import('./pedidos.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/ventas/pedidos',
      etiqueta: 'Pedidos y envíos',
      grupo: 'Depósito',
      permiso: 'pedidos:gestionar',
      orden: 40,
    },
  ],
};
