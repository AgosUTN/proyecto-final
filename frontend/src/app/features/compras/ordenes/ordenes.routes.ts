import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('compras:gestionar')],
    data: { breadcrumb: 'Órdenes de compra' },
    children: [
      {
        path: '',
        title: 'Órdenes de compra',
        loadComponent: () => import('./pages/ordenes-compra-page'),
      },
      {
        // El alta consulta las condiciones del proveedor elegido, que requieren `proveedores:gestionar`
        path: 'nueva',
        title: 'Nueva orden de compra',
        canActivate: [permissionGuard('proveedores:gestionar')],
        data: { breadcrumb: 'Nueva orden' },
        loadComponent: () => import('./pages/orden-compra-form-page'),
      },
      {
        path: ':id/ver',
        title: 'Orden de compra',
        data: { breadcrumb: 'Orden de compra', modo: 'lectura' },
        loadComponent: () => import('./pages/orden-compra-form-page'),
      },
      // Una orden guardada no se edita: su dirección lleva a la ficha
      { path: ':id', pathMatch: 'full', redirectTo: ':id/ver' },
    ],
  },
] satisfies Routes;
