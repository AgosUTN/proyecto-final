import { FeatureDef } from '@core/navigation/feature.types';

/** Nueva venta (mockups 230 y 231): inicia una venta por redes sociales o a un cliente mayorista. */
export const nuevaVentaFeature: FeatureDef = {
  ruta: 'ventas/nueva',
  rutas: () => import('./nueva-venta.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/ventas/nueva',
      etiqueta: 'Nueva venta',
      grupo: 'Ventas',
      permiso: ['ventas:registrar', 'mayoristas:administrar'],
      orden: 20,
    },
  ],
};
