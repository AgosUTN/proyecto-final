import { Routes } from '@angular/router';

export default [
  {
    path: '',
    title: 'Sistema de diseño',
    data: { breadcrumb: 'Sistema de diseño' },
    loadComponent: () => import('./pages/sistema-page'),
  },
  {
    path: 'formulario',
    title: 'Formulario de ejemplo',
    data: { breadcrumb: 'Formulario de ejemplo' },
    loadComponent: () => import('./pages/formulario-ejemplo-page'),
  },
] satisfies Routes;
