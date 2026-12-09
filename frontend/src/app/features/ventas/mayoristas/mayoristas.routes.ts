import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('mayoristas:administrar')],
    data: { breadcrumb: 'Clientes mayoristas' },
    children: [
      {
        path: '',
        title: 'Clientes mayoristas',
        loadComponent: () => import('./pages/clientes-mayoristas-page'),
      },
      {
        path: 'nuevo',
        title: 'Nuevo cliente mayorista',
        data: { breadcrumb: 'Nuevo cliente mayorista' },
        loadComponent: () => import('./pages/cliente-mayorista-form-page'),
      },
      {
        path: ':id/ver',
        title: 'Cliente mayorista',
        data: { breadcrumb: 'Cliente mayorista', modo: 'lectura' },
        loadComponent: () => import('./pages/cliente-mayorista-form-page'),
      },
      {
        path: ':id',
        title: 'Cuenta corriente',
        data: { breadcrumb: 'Cuenta corriente' },
        loadComponent: () => import('./pages/cliente-mayorista-ficha-page'),
      },
      {
        path: ':id/venta',
        title: 'Venta mayorista',
        data: { breadcrumb: 'Venta mayorista' },
        loadComponent: () => import('./pages/venta-mayorista-page'),
      },
      {
        path: ':id/editar',
        title: 'Editar cliente mayorista',
        data: { breadcrumb: 'Editar cliente mayorista' },
        loadComponent: () => import('./pages/cliente-mayorista-form-page'),
      },
    ],
  },
] satisfies Routes;
