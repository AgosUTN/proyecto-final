import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('analisis:leer')],
    title: 'Stock sin rotación',
    data: { breadcrumb: 'Stock sin rotación' },
    loadComponent: () => import('./pages/sin-rotacion-page'),
  },
] satisfies Routes;
