import { FeatureDef } from '@core/navigation/feature.types';

export const proveedoresFeature: FeatureDef = {
  ruta: 'compras/proveedores',
  rutas: () => import('./proveedores.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/compras/proveedores',
      etiqueta: 'Proveedores',
      grupo: 'Compras',
      // Con cualquiera de los dos se ve una de las pestañas: proveedores o condiciones de pago.
      permiso: ['proveedores:gestionar', 'compras:gestionar'],
      orden: 20,
    },
  ],
  fichas: [
    {
      clave: 'proveedor',
      entidad: 'Proveedor',
      permiso: 'proveedores:gestionar',
      componente: () => import('./pages/proveedor-form-page').then((m) => m.default),
    },
    {
      clave: 'condicion-pago',
      entidad: 'Condición de pago',
      permiso: 'compras:gestionar',
      componente: () => import('./pages/condicion-pago-ficha').then((m) => m.default),
      ubicacion: 'Compras › Proveedores › Condiciones de pago',
    },
  ],
};
