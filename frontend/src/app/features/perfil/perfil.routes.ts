import { Routes } from '@angular/router';

// Única feature sin `permissionGuard` (arquitectura-frontend.md, sección 5.6): cada usuario opera sobre su propia
// cuenta, de modo que alcanza con la sesión, que exige el shell.
export default [
  {
    path: '',
    title: 'Perfil',
    data: { breadcrumb: 'Perfil' },
    loadComponent: () => import('./pages/perfil-page'),
  },
] satisfies Routes;
