import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('stock:leer')],
    data: { breadcrumb: 'Stock y variantes' },
    children: [
      {
        path: '',
        title: 'Stock y variantes',
        loadComponent: () => import('./pages/stock-page'),
      },
      {
        path: 'movimientos',
        title: 'Movimientos de stock',
        data: { breadcrumb: 'Movimientos' },
        loadComponent: () => import('./pages/movimientos-page'),
      },
    ],
  },
] satisfies Routes;
