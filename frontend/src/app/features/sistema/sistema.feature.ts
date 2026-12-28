import { FeatureDef } from '@core/navigation/feature.types';

/** Guía viva del sistema de diseño. Solo se registra en desarrollo (app.features.ts). */
export const sistemaFeature: FeatureDef = {
  ruta: 'sistema',
  rutas: () => import('./sistema.routes').then((m) => m.default),
  // Ficha del formulario de ejemplo, para el «Ver» del selector de referencia de la guía
  fichas: [
    {
      clave: 'ejemplo',
      entidad: 'Registro de ejemplo',
      ubicacion: 'Sistema de diseño › Formulario de ejemplo',
      componente: () => import('./pages/formulario-ejemplo-page').then((m) => m.default),
    },
  ],
};
