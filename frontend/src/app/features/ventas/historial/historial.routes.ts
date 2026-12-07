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
        // Quien registra una venta consulta su resultado, aunque no tenga acceso al historial
        path: ':id',
        title: 'Venta',
        canActivate: [permissionGuard('ventas:leer', 'ventas:registrar')],
        data: { breadcrumb: 'Venta' },
        loadComponent: () => import('./pages/venta-detalle-page'),
      },
    ],
  },
] satisfies Routes;
