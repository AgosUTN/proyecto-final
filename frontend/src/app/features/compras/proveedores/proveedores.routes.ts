import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { permissionGuard } from '@core/auth/permission.guard';
import { RUTA_SECCION_PROVEEDORES } from './proveedores.secciones';

/** Sin `proveedores:gestionar`, la pantalla abre en la pestaña de condiciones de pago. */
const listadoDeProveedores: CanActivateFn = () =>
  inject(AuthStore).puede('proveedores:gestionar') ||
  inject(Router).parseUrl(RUTA_SECCION_PROVEEDORES.condiciones);

export default [
  {
    path: '',
    canActivate: [permissionGuard('proveedores:gestionar', 'compras:gestionar')],
    data: { breadcrumb: 'Proveedores' },
    children: [
      {
        path: '',
        title: 'Proveedores',
        canActivate: [listadoDeProveedores],
        loadComponent: () => import('./pages/proveedores-page'),
      },
      {
        // Antes de `:id`, para que no se interprete como un id
        path: 'condiciones-de-pago',
        title: 'Condiciones de pago',
        canActivate: [permissionGuard('compras:gestionar')],
        data: { breadcrumb: 'Condiciones de pago' },
        loadComponent: () => import('./pages/condiciones-pago-page'),
      },
      {
        path: 'nuevo',
        title: 'Nuevo proveedor',
        canActivate: [permissionGuard('proveedores:gestionar')],
        data: { breadcrumb: 'Nuevo proveedor' },
        loadComponent: () => import('./pages/proveedor-form-page'),
      },
      {
        path: ':id/ver',
        title: 'Proveedor',
        canActivate: [permissionGuard('proveedores:gestionar')],
        data: { breadcrumb: 'Proveedor', modo: 'lectura' },
        loadComponent: () => import('./pages/proveedor-form-page'),
      },
      {
        path: ':id',
        title: 'Editar proveedor',
        canActivate: [permissionGuard('proveedores:gestionar')],
        data: { breadcrumb: 'Editar proveedor' },
        loadComponent: () => import('./pages/proveedor-form-page'),
      },
    ],
  },
] satisfies Routes;
