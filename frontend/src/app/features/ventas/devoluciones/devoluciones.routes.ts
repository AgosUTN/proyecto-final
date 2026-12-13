import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [
      permissionGuard('devoluciones:registrar', 'devoluciones:verificar', 'devoluciones:evaluar'),
    ],
    data: { breadcrumb: 'Devoluciones' },
    children: [
      { path: '', title: 'Devoluciones', loadComponent: () => import('./pages/devoluciones-page') },
      {
        path: 'nueva',
        title: 'Solicitar devolución',
        canActivate: [permissionGuard('devoluciones:registrar')],
        data: { breadcrumb: 'Solicitud' },
        loadComponent: () => import('./pages/solicitud-devolucion-page'),
      },
      {
        path: ':id',
        title: 'Devolución',
        data: { breadcrumb: 'Devolución' },
        loadComponent: () => import('./pages/devolucion-detalle-page'),
      },
    ],
  },
] satisfies Routes;
