import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { construirMenu } from '@core/navigation/navegacion';
import { condicionesPagoFeature } from './condiciones-pago.feature';

describe('Feature de condiciones de pago', () => {
  const conPermisos = (permisos: Permiso[]) => (permiso: Permiso) => permisos.includes(permiso);

  it('ofrece el ítem del menú en Compras solo con compras:gestionar', () => {
    const con = construirMenu([condicionesPagoFeature], conPermisos(['compras:gestionar']));
    expect(con).toEqual([
      {
        grupo: 'Compras',
        items: [
          expect.objectContaining({
            etiqueta: 'Condiciones de pago',
            ruta: '/compras/condiciones-de-pago',
          }),
        ],
      },
    ]);
    expect(construirMenu([condicionesPagoFeature], conPermisos(['proveedores:gestionar']))).toEqual(
      [],
    );
  });

  it('la ruta exige compras:gestionar y, sin él, lleva a /sin-permiso', async () => {
    const [ruta] = await condicionesPagoFeature.rutas();
    const [guard] = ruta!.canActivate as ((...args: unknown[]) => boolean | UrlTree)[];
    const ejecutar = (permisos: Permiso[]) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: AuthStore, useValue: { puede: conPermisos(permisos) } },
        ],
      });
      return TestBed.runInInjectionContext(() =>
        guard!({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );
    };
    expect(ejecutar(['compras:gestionar'])).toBe(true);
    expect((ejecutar(['proveedores:gestionar']) as UrlTree).toString()).toBe('/sin-permiso');
  });
});
