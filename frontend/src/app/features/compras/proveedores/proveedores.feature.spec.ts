import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Route,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { construirMenu } from '@core/navigation/navegacion';
import { proveedoresFeature } from './proveedores.feature';

type Guard = (...args: unknown[]) => boolean | UrlTree;

describe('Feature de proveedores', () => {
  const conPermisos = (permisos: Permiso[]) => (permiso: Permiso) => permisos.includes(permiso);

  const ejecutar = (guard: Guard, permisos: Permiso[]) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { puede: conPermisos(permisos) } },
      ],
    });
    return TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  };
  const resultado = (valor: boolean | UrlTree) => (valor === true ? true : valor.toString());

  async function hijas(): Promise<Route[]> {
    const [padre] = await proveedoresFeature.rutas();
    return padre!.children!;
  }
  const guardDe = (ruta: Route) => (ruta.canActivate as Guard[])[0]!;

  it('ofrece Proveedores en Compras con cualquiera de los dos permisos de sus pestañas', () => {
    for (const permisos of [['proveedores:gestionar'], ['compras:gestionar']] as Permiso[][]) {
      expect(construirMenu([proveedoresFeature], conPermisos(permisos))).toEqual([
        {
          grupo: 'Compras',
          items: [
            expect.objectContaining({ etiqueta: 'Proveedores', ruta: '/compras/proveedores' }),
          ],
        },
      ]);
    }
    expect(construirMenu([proveedoresFeature], conPermisos(['stock:leer']))).toEqual([]);
  });

  it('la pestaña de condiciones de pago exige compras:gestionar y, sin él, lleva a /sin-permiso', async () => {
    const condiciones = (await hijas()).find((r) => r.path === 'condiciones-de-pago')!;
    expect(resultado(ejecutar(guardDe(condiciones), ['compras:gestionar']))).toBe(true);
    expect(resultado(ejecutar(guardDe(condiciones), ['proveedores:gestionar']))).toBe(
      '/sin-permiso',
    );
  });

  it('sin proveedores:gestionar, el listado abre en la pestaña de condiciones de pago', async () => {
    const listado = (await hijas()).find((r) => r.path === '')!;
    expect(resultado(ejecutar(guardDe(listado), ['proveedores:gestionar']))).toBe(true);
    expect(resultado(ejecutar(guardDe(listado), ['compras:gestionar']))).toBe(
      '/compras/proveedores/condiciones-de-pago',
    );
  });

  it('la ficha de la condición de pago indica su pantalla dentro de proveedores', () => {
    expect(proveedoresFeature.fichas?.find((f) => f.clave === 'condicion-pago')).toEqual(
      expect.objectContaining({ ubicacion: 'Compras › Proveedores › Condiciones de pago' }),
    );
  });
});
