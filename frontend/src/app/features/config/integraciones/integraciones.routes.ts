import { Routes } from '@angular/router';
import { permissionGuard } from '@core/auth/permission.guard';

// Configuración de los servicios externos conectados; hoy, Tiendanube (convenciones de la API, sección 7.12, mockup
// 229). La ruta de la configuración se conserva: a ella vuelve la vinculación de la tienda.
export default [
  {
    path: '',
    canActivate: [permissionGuard('parametros:editar')],
    data: { breadcrumb: 'Integraciones' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'tiendanube/configuracion' },
      {
        path: 'tiendanube/configuracion',
        title: 'Configuración de Tiendanube',
        data: { breadcrumb: 'Tiendanube' },
        loadComponent: () => import('./pages/configuracion-page'),
      },
    ],
  },
] satisfies Routes;
