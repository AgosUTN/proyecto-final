import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('ventas:registrar')],
    title: 'Venta en mostrador',
    data: { breadcrumb: 'Venta en mostrador' },
    loadComponent: () => import('./pages/mostrador-page'),
  },
] satisfies Routes;
