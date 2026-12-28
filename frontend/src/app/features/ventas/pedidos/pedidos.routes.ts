import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('pedidos:gestionar')],
    data: { breadcrumb: 'Pedidos' },
    children: [
      { path: '', title: 'Pedidos', loadComponent: () => import('./pages/pedidos-page') },
      {
        path: ':id',
        title: 'Pedido',
        data: { breadcrumb: 'Pedido' },
        loadComponent: () => import('./pages/pedido-detalle-page'),
      },
    ],
  },
] satisfies Routes;
