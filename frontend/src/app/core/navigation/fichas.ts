import { Provider, inject } from '@angular/core';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso, cumplePermiso } from '@core/auth/permisos';
import { FichaRegistrada, REGISTRO_FICHAS } from '@shared/ui';
import { FEATURES, FeatureDef } from './feature.types';

/**
 * Reúne las fichas que declaran las features (`FeatureDef.fichas`), por clave. Cada ficha queda disponible según el
 * permiso de su entidad. Sin ubicación propia, la pantalla donde se modifica es el grupo y la etiqueta del primer ítem
 * de menú de su feature.
 */
export function registroDeFichas(
  features: FeatureDef[],
  puede: (permiso: Permiso) => boolean,
): ReadonlyMap<string, FichaRegistrada> {
  const registro = new Map<string, FichaRegistrada>();
  for (const feature of features) {
    const item = feature.nav?.[0];
    const ubicacionMenu = item
      ? [item.grupo ?? feature.grupo, item.etiqueta].filter(Boolean).join(' › ')
      : '';
    for (const ficha of feature.fichas ?? []) {
      const permiso = ficha.permiso;
      registro.set(ficha.clave, {
        entidad: ficha.entidad,
        ubicacion: ficha.ubicacion ?? ubicacionMenu,
        componente: ficha.componente,
        permitida: () => (permiso ? cumplePermiso(permiso, puede) : true),
      });
    }
  }
  return registro;
}

/** Provee a los selectores de referencia las fichas de todas las features registradas (app.config.ts). */
export function provideFichas(): Provider {
  return {
    provide: REGISTRO_FICHAS,
    useFactory: () => {
      const auth = inject(AuthStore);
      return registroDeFichas(inject(FEATURES), (permiso) => auth.puede(permiso));
    },
  };
}
