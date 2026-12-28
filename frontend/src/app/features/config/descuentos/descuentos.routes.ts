import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('descuentos:editar')],
    data: { breadcrumb: 'Promociones' },
    title: 'Promociones',
    loadComponent: () => import('./pages/descuentos-page'),
  },
] satisfies Routes;
