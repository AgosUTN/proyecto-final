import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
import RolFormPage from './rol-form-page';

@Component({ template: '' })
class Vacio {}

/** Crea el alta; las pestañas solo aparecen en teléfono (debajo de 640 px). */
async function crear(telefono = true) {
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'config/usuarios/roles', component: Vacio },
          { path: 'config/usuarios/roles/nuevo', component: RolFormPage },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/config/usuarios/roles/nuevo');
  await harness.fixture.whenStable();
  const raiz = harness.routeNativeElement as HTMLElement;
  const pestana = (nombre: string) =>
    [...raiz.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((p) =>
      p.textContent?.includes(nombre),
    )!;
  const escribir = (control: string, valor: string) => {
    const campo = raiz.querySelector(`[formControlName="${control}"]`) as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  };
  return { harness, backend, raiz, pestana, escribir, enviar };
}

describe('Formulario de rol', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('en escritorio y tablet muestra las dos secciones a la vez, sin pestañas', async () => {
    const f = await crear(false);
    expect(f.raiz.querySelector('[role="tablist"]')).toBeNull();
    const titulos = [...f.raiz.querySelectorAll('.bloque-formulario__titulo')].map((t) =>
      t.textContent?.trim(),
    );
    expect(titulos).toEqual(['Datos generales', 'Permisos']);
    expect(f.raiz.textContent).not.toContain('Sección siguiente');
  });

  it('la pestaña Permisos muestra cuántos permisos están seleccionados', async () => {
    const f = await crear();
    expect(f.pestana('Permisos').querySelector('.contador')!.textContent?.trim()).toBe('0');
    f.pestana('Permisos').click();
    await f.harness.fixture.whenStable();
    (f.raiz.querySelector('.permisos__lista input[type="checkbox"]') as HTMLInputElement).click();
    await f.harness.fixture.whenStable();
    expect(f.pestana('Permisos').querySelector('.contador')!.textContent?.trim()).toBe('1');
  });

  it('sin permisos no envía el alta y lleva a la pestaña Permisos con su error', async () => {
    const f = await crear();
    f.escribir('nombre', 'Vendedor');
    f.escribir('descripcion', 'Registra ventas en el mostrador.');
    await f.enviar();

    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);
    expect(f.pestana('Permisos').getAttribute('aria-selected')).toBe('true');
    expect(f.pestana('Permisos').textContent).toContain('1 campo con error');
    expect(f.pestana('Datos generales').textContent).toContain('Sección completa');
    expect(f.raiz.textContent).toContain('1 campo requiere corrección en Permisos.');
  });
});
