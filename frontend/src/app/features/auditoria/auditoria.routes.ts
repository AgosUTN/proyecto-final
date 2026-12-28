import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('auditoria:leer')],
    title: 'Auditoría',
    data: { breadcrumb: 'Auditoría' },
    loadComponent: () => import('./pages/auditoria-page'),
  },
] satisfies Routes;
