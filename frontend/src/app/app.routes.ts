import { Route, Routes } from '@angular/router';
import { authGuard, invitadoGuard } from '@core/auth/auth.guard';
import { FeatureDef } from '@core/navigation/feature.types';
import { ConfigBreadcrumb } from '@core/navigation/breadcrumbs';
import { Shell } from '@layout/shell';
import { FEATURES_APP } from './app.features';

/** Ruta de una feature. Su grupo del menú aparece como miga no navegable ("Depósito / Stock"). */
function rutaDeFeature(f: FeatureDef): Route {
  const grupo = f.nav?.[0]?.grupo ?? f.grupo;
  return {
    path: f.ruta,
    data: grupo ? { breadcrumb: { label: grupo, link: false } satisfies ConfigBreadcrumb } : {},
    loadChildren: f.rutas,
  };
}

/** Las rutas más específicas primero: 'ventas/mostrador' antes que 'ventas'. */
const porEspecificidad = (a: FeatureDef, b: FeatureDef) =>
  b.ruta.split('/').length - a.ruta.split('/').length;

const internas = FEATURES_APP.filter((f) => !f.publica).sort(porEspecificidad);

/**
 * Direcciones anteriores al rediseño de la navegación (mockups 223 a 231), que llevan a la pantalla en su nuevo lugar.
 * Van antes que las features, cuyas rutas las contienen.
 */
const ANTERIORES: Routes = [
  ['compras/condiciones-de-pago', '/compras/proveedores/condiciones-de-pago'],
  ['config/integraciones/tiendanube/compras', '/ventas/tienda-online'],
  ['config/integraciones/tiendanube', '/catalogo/tienda-online'],
].map(([path, redirectTo]) => ({ path, pathMatch: 'full', redirectTo }));

// Pendiente según arquitectura-frontend.md: shell público de la tienda (5.4).
export const routes: Routes = [
  {
    path: 'login',
    canActivate: [invitadoGuard],
    loadChildren: () => import('@features/auth/auth.routes'),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'panel' },
      ...ANTERIORES,
      ...internas.map(rutaDeFeature),
      {
        path: 'sin-permiso',
        title: 'Acceso restringido',
        data: { breadcrumb: 'Acceso restringido' },
        loadComponent: () => import('@layout/errores/sin-permiso-page'),
      },
      {
        path: '**',
        title: 'Página no encontrada',
        data: { breadcrumb: 'Página no encontrada' },
        loadComponent: () => import('@layout/errores/no-encontrado-page'),
      },
    ],
  },
];
