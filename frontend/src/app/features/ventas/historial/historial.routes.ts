import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    data: { breadcrumb: 'Historial de ventas' },
    children: [
      {
        path: '',
        title: 'Historial de ventas',
        canActivate: [permissionGuard('ventas:leer')],
        loadComponent: () => import('./pages/ventas-page'),
      },
      {
        // Antes de `:id`, para que no se interprete como un id
        path: 'tienda-online',
        title: 'Ventas de la tienda online',
        canActivate: [permissionGuard('ventas:leer')],
        data: { breadcrumb: 'Tienda online' },
        loadComponent: () => import('./pages/ventas-tienda-page'),
      },
      {
        // Quien registra una venta consulta su resultado, aunque no tenga acceso al historial
        path: ':id',
        title: 'Venta',
        canActivate: [permissionGuard('ventas:leer', 'ventas:registrar', 'ventas:editar')],
        data: { breadcrumb: 'Venta' },
        loadComponent: () => import('./pages/venta-detalle-page'),
      },
      {
        path: ':id/editar',
        title: 'Editar venta',
        canActivate: [permissionGuard('ventas:editar')],
        data: { breadcrumb: 'Editar venta' },
        loadComponent: () => import('./pages/venta-editar-page'),
      },
      {
        path: ':id/nota-de-credito',
        title: 'Nota de crédito',
        canActivate: [permissionGuard('ventas:cancelar')],
        data: { breadcrumb: 'Nota de crédito' },
        loadComponent: () => import('./pages/nota-credito-page'),
      },
      {
        // Compra de la tienda online que no se registró como venta por un problema
        path: 'compras/:id/completar',
        title: 'Completar compra',
        canActivate: [permissionGuard('ventas:editar')],
        data: { breadcrumb: 'Completar compra' },
        loadComponent: () => import('./pages/compra-completar-page'),
      },
    ],
  },
] satisfies Routes;
