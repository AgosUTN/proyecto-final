import { FeatureDef } from '@core/navigation/feature.types';

export const redesSocialesFeature: FeatureDef = {
  ruta: 'ventas/redes-sociales',
  rutas: () => import('./redes-sociales.routes').then((m) => m.default),
  // Sin ítem de menú: se llega desde Nueva venta.
  grupo: 'Ventas',
};
