import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('recepciones:registrar', 'recepciones:resolver')],
    data: { breadcrumb: 'Recepciones' },
    children: [
      {
        path: '',
        title: 'Recepciones',
        loadComponent: () => import('./pages/recepciones-page'),
      },
      {
        path: 'nueva',
        title: 'Nueva recepción',
        canActivate: [permissionGuard('recepciones:registrar')],
        data: { breadcrumb: 'Nueva recepción' },
        loadComponent: () => import('./pages/recepcion-form-page'),
      },
      {
        // Antes de `:id`, para que no se interprete como un id
        path: 'incidencias',
        title: 'Incidencias de recepción',
        canActivate: [permissionGuard('recepciones:resolver')],
        data: { breadcrumb: 'Incidencias' },
        loadComponent: () => import('./pages/incidencias-page'),
      },
      {
        path: ':id/ver',
        title: 'Recepción',
        data: { breadcrumb: 'Recepción', modo: 'lectura' },
        loadComponent: () => import('./pages/recepcion-form-page'),
      },
      // Una recepción guardada no se edita: su dirección lleva a la ficha
      { path: ':id', pathMatch: 'full', redirectTo: ':id/ver' },
    ],
  },
] satisfies Routes;
