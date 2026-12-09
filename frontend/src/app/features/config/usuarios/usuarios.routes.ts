import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

// «roles» va antes de «:id» para que no se interprete como el id de un usuario.
export default [
  {
    path: '',
    canActivate: [permissionGuard('usuarios:administrar')],
    data: { breadcrumb: 'Usuarios y roles' },
    children: [
      {
        path: '',
        title: 'Usuarios',
        loadComponent: () => import('./pages/usuarios-page'),
      },
      {
        path: 'roles',
        data: { breadcrumb: 'Roles' },
        children: [
          {
            path: '',
            title: 'Roles',
            loadComponent: () => import('./pages/roles-page'),
          },
          {
            path: 'nuevo',
            title: 'Nuevo rol',
            data: { breadcrumb: 'Nuevo rol' },
            loadComponent: () => import('./pages/rol-form-page'),
          },
          {
            path: ':id/ver',
            title: 'Rol',
            data: { breadcrumb: 'Rol', modo: 'lectura' },
            loadComponent: () => import('./pages/rol-form-page'),
          },
          {
            path: ':id',
            title: 'Editar rol',
            data: { breadcrumb: 'Editar rol' },
            loadComponent: () => import('./pages/rol-form-page'),
          },
        ],
      },
      {
        path: 'nuevo',
        title: 'Nuevo usuario',
        data: { breadcrumb: 'Nuevo usuario' },
        loadComponent: () => import('./pages/usuario-form-page'),
      },
      {
        path: ':id/ver',
        title: 'Usuario',
        data: { breadcrumb: 'Usuario', modo: 'lectura' },
        loadComponent: () => import('./pages/usuario-form-page'),
      },
      {
        path: ':id',
        title: 'Editar usuario',
        data: { breadcrumb: 'Editar usuario' },
        loadComponent: () => import('./pages/usuario-form-page'),
      },
    ],
  },
] satisfies Routes;
