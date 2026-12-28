import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('compras:gestionar')],
    data: { breadcrumb: 'Condiciones de pago' },
    title: 'Condiciones de pago',
    loadComponent: () => import('./pages/condiciones-pago-page'),
  },
] satisfies Routes;
