import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('ventas:registrar')],
    title: 'Mostrador',
    data: { breadcrumb: 'Mostrador' },
    loadComponent: () => import('./pages/mostrador-page'),
  },
] satisfies Routes;
