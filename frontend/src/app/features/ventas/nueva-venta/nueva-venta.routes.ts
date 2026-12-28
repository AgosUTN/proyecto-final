import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('ventas:registrar', 'mayoristas:administrar')],
    title: 'Nueva venta',
    data: { breadcrumb: 'Nueva venta' },
    loadComponent: () => import('./pages/nueva-venta-page'),
  },
] satisfies Routes;
