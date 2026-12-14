import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('compras:gestionar')],
    data: { breadcrumb: 'Compromisos de pago' },
    children: [
      {
        path: '',
        title: 'Compromisos de pago',
        loadComponent: () => import('./pages/compromisos-page'),
      },
      {
        path: 'vencimientos',
        title: 'Vencimientos',
        data: { breadcrumb: 'Vencimientos' },
        loadComponent: () => import('./pages/vencimientos-page'),
      },
      {
        path: ':id/ver',
        title: 'Compromiso de pago',
        data: { breadcrumb: 'Compromiso', modo: 'lectura' },
        loadComponent: () => import('./pages/compromiso-ficha-page'),
      },
      // Un compromiso no se edita: su dirección lleva a la ficha
      { path: ':id', pathMatch: 'full', redirectTo: ':id/ver' },
    ],
  },
] satisfies Routes;
