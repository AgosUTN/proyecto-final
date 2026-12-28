import { FeatureDef } from '@core/navigation/feature.types';

/**
 * Perfil del usuario de la sesión. Sin ítem de menú: se accede desde el nombre del usuario, al pie del menú lateral.
 */
export const perfilFeature: FeatureDef = {
  ruta: 'perfil',
  rutas: () => import('./perfil.routes').then((m) => m.default),
};
