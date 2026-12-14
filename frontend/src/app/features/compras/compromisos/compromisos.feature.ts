import { inject } from '@angular/core';
import { FeatureDef } from '@core/navigation/feature.types';
import { ContadorVencimientos } from './data-access/contador-vencimientos';

export const compromisosFeature: FeatureDef = {
  ruta: 'compras/compromisos',
  rutas: () => import('./compromisos.routes').then((m) => m.default),
  nav: [
    {
      ruta: '/compras/compromisos',
      etiqueta: 'Compromisos de pago',
      grupo: 'Compras',
      permiso: 'compras:gestionar',
      orden: 14,
      contador: () => inject(ContadorVencimientos).aviso,
    },
  ],
  fichas: [
    {
      clave: 'compromiso-pago',
      entidad: 'Compromiso de pago',
      permiso: 'compras:gestionar',
      componente: () => import('./pages/compromiso-ficha-page').then((m) => m.default),
    },
  ],
};
