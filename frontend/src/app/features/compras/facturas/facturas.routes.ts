import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

export default [
  {
    path: '',
    canActivate: [permissionGuard('compras:gestionar')],
    data: { breadcrumb: 'Facturas de proveedores' },
    children: [
      {
        path: '',
        title: 'Facturas de proveedores',
        loadComponent: () => import('./pages/facturas-page'),
      },
      {
        // Con `?factura=12` se abre como nota de crédito de esa factura
        path: 'nueva',
        title: 'Nueva factura de proveedor',
        data: { breadcrumb: 'Nuevo comprobante' },
        loadComponent: () => import('./pages/comprobante-form-page'),
      },
      {
        path: ':id/ver',
        title: 'Comprobante de proveedor',
        data: { breadcrumb: 'Comprobante', modo: 'lectura' },
        loadComponent: () => import('./pages/comprobante-ficha-page'),
      },
      // Un comprobante registrado no se edita: su dirección lleva a la ficha
      { path: ':id', pathMatch: 'full', redirectTo: ':id/ver' },
    ],
  },
] satisfies Routes;
