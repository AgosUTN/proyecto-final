import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('proveedores:gestionar')],
    data: { breadcrumb: 'Proveedores' },
    children: [
      {
        path: '',
        title: 'Proveedores',
        loadComponent: () => import('./pages/proveedores-page'),
      },
      {
        path: 'nuevo',
        title: 'Nuevo proveedor',
        data: { breadcrumb: 'Nuevo proveedor' },
        loadComponent: () => import('./pages/proveedor-form-page'),
      },
      {
        path: ':id/ver',
        title: 'Proveedor',
        data: { breadcrumb: 'Proveedor', modo: 'lectura' },
        loadComponent: () => import('./pages/proveedor-form-page'),
      },
      {
        path: ':id',
        title: 'Editar proveedor',
        data: { breadcrumb: 'Editar proveedor' },
        loadComponent: () => import('./pages/proveedor-form-page'),
      },
    ],
  },
] satisfies Routes;
