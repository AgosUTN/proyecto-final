import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

// Catálogo › Tienda online (mockup 228): los productos agregados a la tienda, su precio y su estado en Tiendanube.
export default [
  {
    path: '',
    title: 'Tienda online',
    canActivate: [permissionGuard('productos:editar', 'parametros:editar')],
    data: { breadcrumb: 'Tienda online' },
    loadComponent: () => import('./pages/tiendanube-page'),
  },
] satisfies Routes;
