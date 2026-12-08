import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('ventas:registrar')],
    title: 'Venta por redes sociales',
    data: { breadcrumb: 'Venta por redes sociales' },
    loadComponent: () => import('./pages/venta-redes-sociales-page'),
  },
] satisfies Routes;
