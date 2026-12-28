import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('analisis:leer')],
    title: 'Productos sin rotación',
    data: { breadcrumb: 'Productos sin rotación' },
    loadComponent: () => import('./pages/sin-rotacion-page'),
  },
] satisfies Routes;
