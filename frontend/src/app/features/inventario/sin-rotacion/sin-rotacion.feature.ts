import { FeatureDef } from '@core/navigation/feature.types';

export const sinRotacionFeature: FeatureDef = {
  ruta: 'inventario/sin-rotacion',
  rutas: () => import('./sin-rotacion.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/inventario/sin-rotacion',
      etiqueta: 'Productos sin rotación',
      grupo: 'Análisis',
      permiso: 'analisis:leer',
      orden: 30,
    },
  ],
};
