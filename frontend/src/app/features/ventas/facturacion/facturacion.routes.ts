import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('ventas:leer')],
    data: { breadcrumb: 'Facturación' },
    children: [
      {
        path: '',
        title: 'Facturación',
        loadComponent: () => import('./pages/comprobantes-page'),
      },
      {
        path: 'pendientes',
        title: 'Ventas pendientes de facturación',
        data: { breadcrumb: 'Pendientes de facturación' },
        loadComponent: () => import('./pages/pendientes-page'),
      },
    ],
  },
] satisfies Routes;
