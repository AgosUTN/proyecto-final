import { FeatureDef } from '@core/navigation/feature.types';

export const facturasFeature: FeatureDef = {
  ruta: 'compras/facturas',
  rutas: () => import('./facturas.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/compras/facturas',
      etiqueta: 'Facturas de proveedores',
      grupo: 'Compras',
      permiso: 'compras:gestionar',
      orden: 12,
    },
  ],
  fichas: [
    {
      clave: 'comprobante-proveedor',
      entidad: 'Comprobante de proveedor',
      permiso: 'compras:gestionar',
      componente: () => import('./pages/comprobante-ficha-page').then((m) => m.default),
    },
  ],
};
