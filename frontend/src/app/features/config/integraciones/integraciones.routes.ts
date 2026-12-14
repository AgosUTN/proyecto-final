import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

// Una pestaña por servicio externo conectado; hoy, Tiendanube (convenciones de la API, sección 7.12).
export default [
  {
    path: '',
    canActivate: [permissionGuard('parametros:editar')],
    data: { breadcrumb: 'Integraciones' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'tiendanube' },
      {
        path: 'tiendanube',
        title: 'Integraciones',
        loadComponent: () => import('./pages/tiendanube-page'),
      },
      {
        path: 'tiendanube/compras',
        title: 'Compras de la tienda',
        loadComponent: () => import('./pages/compras-page'),
      },
      {
        path: 'tiendanube/configuracion',
        title: 'Configuración de Tiendanube',
        data: { breadcrumb: 'Tiendanube' },
        loadComponent: () => import('./pages/configuracion-page'),
      },
    ],
  },
] satisfies Routes;
