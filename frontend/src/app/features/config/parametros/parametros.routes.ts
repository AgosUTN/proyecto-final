import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

// Una ruta por pestaña.
export default [
  {
    path: '',
    canActivate: [permissionGuard('parametros:editar')],
    data: { breadcrumb: 'Parámetros' },
    children: [
      {
        path: '',
        title: 'Canales de venta',
        loadComponent: () => import('./pages/canales-page'),
      },
      {
        path: 'medios-de-pago',
        title: 'Medios de pago',
        data: { breadcrumb: 'Medios de pago' },
        loadComponent: () => import('./pages/medios-page'),
      },
      {
        path: 'politica-de-devolucion',
        title: 'Política de devolución',
        data: { breadcrumb: 'Política de devolución' },
        loadComponent: () => import('./pages/politica-page'),
      },
      {
        path: 'datos-fiscales',
        title: 'Datos fiscales',
        data: { breadcrumb: 'Datos fiscales' },
        loadComponent: () => import('./pages/datos-fiscales-page'),
      },
      {
        path: 'tolerancias-de-compra',
        title: 'Tolerancias de compra',
        data: { breadcrumb: 'Tolerancias de compra' },
        loadComponent: () => import('./pages/tolerancias-page'),
      },
      {
        path: 'vencimientos',
        title: 'Vencimientos',
        data: { breadcrumb: 'Vencimientos' },
        loadComponent: () => import('./pages/vencimientos-page'),
      },
      {
        path: 'tarifas-de-envio',
        title: 'Tarifas de envío',
        data: { breadcrumb: 'Tarifas de envío' },
        loadComponent: () => import('./pages/tarifas-page'),
      },
      // La configuración de Tiendanube pasó a Configuración › Integraciones
      { path: 'tiendanube', redirectTo: '/config/integraciones/tiendanube/configuracion' },
    ],
  },
] satisfies Routes;
