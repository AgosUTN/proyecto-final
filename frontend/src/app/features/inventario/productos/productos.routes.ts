import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('productos:leer')],
    data: { breadcrumb: 'Productos' },
    children: [
      {
        path: '',
        title: 'Productos',
        loadComponent: () => import('./pages/productos-page'),
      },
      {
        path: 'nuevo',
        title: 'Nuevo producto',
        canActivate: [permissionGuard('productos:editar')],
        data: { breadcrumb: 'Nuevo producto' },
        loadComponent: () => import('./pages/producto-form-page'),
      },
      {
        path: ':id/ver',
        title: 'Producto',
        data: { breadcrumb: 'Producto', modo: 'lectura' },
        loadComponent: () => import('./pages/producto-form-page'),
      },
      {
        path: ':id',
        title: 'Producto',
        data: { breadcrumb: 'Producto' },
        loadComponent: () => import('./pages/producto-form-page'),
      },
    ],
  },
] satisfies Routes;
