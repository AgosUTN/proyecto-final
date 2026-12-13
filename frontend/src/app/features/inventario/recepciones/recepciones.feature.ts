import { FeatureDef } from '@core/navigation/feature.types';

export const recepcionesFeature: FeatureDef = {
  ruta: 'inventario/recepciones',
  rutas: () => import('./recepciones.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/inventario/recepciones',
      etiqueta: 'Recepciones',
      grupo: 'Inventario',
      // Quien resuelve las incidencias (compras) puede no registrar recepciones
      permiso: ['recepciones:registrar', 'recepciones:resolver'],
      orden: 40,
    },
  ],
  fichas: [
    {
      clave: 'recepcion',
      entidad: 'Recepción',
      permiso: ['recepciones:registrar', 'recepciones:resolver'],
      componente: () => import('./pages/recepcion-form-page').then((m) => m.default),
    },
  ],
};
