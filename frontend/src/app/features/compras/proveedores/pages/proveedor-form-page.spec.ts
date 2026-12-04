import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
import ProveedorFormPage from './proveedor-form-page';

@Component({ template: '' })
class Vacio {}

const esperar = () => new Promise((r) => setTimeout(r, 0));

/** Crea el alta; las pestañas solo aparecen en teléfono (debajo de 640 px). */
async function crear(telefono = true) {
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'compras/proveedores', component: Vacio },
          { path: 'compras/proveedores/nuevo', component: ProveedorFormPage },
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
  await harness.navigateByUrl('/compras/proveedores/nuevo');
  await harness.fixture.whenStable();
  const raiz = harness.routeNativeElement as HTMLElement;

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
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
  return { harness, backend, raiz, texto, pestana, escribir, enviar };
}

describe('Formulario de proveedor', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('en escritorio y tablet muestra las dos secciones a la vez, sin pestañas', async () => {
    const f = await crear(false);
    expect(f.raiz.querySelector('[role="tablist"]')).toBeNull();
    const titulos = [...f.raiz.querySelectorAll('.bloque-formulario__titulo')].map((t) =>
      t.textContent?.trim(),
    );
    expect(titulos).toEqual(['Identificación y contacto', 'Condiciones comerciales']);
    expect(f.raiz.textContent).not.toContain('Sección siguiente');
  });

  it('en teléfono organiza el formulario en dos pestañas y muestra la primera', async () => {
    const f = await crear();
    expect(f.pestana('Identificación y contacto').getAttribute('aria-selected')).toBe('true');
    expect(f.pestana('Condiciones comerciales').getAttribute('aria-selected')).toBe('false');
    expect(f.texto()).toContain('Nuevo proveedor');
  });

  it('informa un dígito verificador incorrecto del CUIT sin enviar el formulario', async () => {
    const f = await crear();
    f.escribir('cuit', '20-12345678-7');
    const cuit = f.raiz.querySelector('[formControlName="cuit"]') as HTMLInputElement;
    cuit.dispatchEvent(new Event('blur'));
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('El dígito verificador del CUIT no es válido. Revisar el número.');

    f.escribir('cuit', '20-12345678-6');
    await f.harness.fixture.whenStable();
    expect(f.texto()).not.toContain('El dígito verificador del CUIT no es válido.');
  });

  it('sin completar no envía, indica los errores de cada pestaña y enfoca la razón social', async () => {
    const f = await crear();
    f.pestana('Condiciones comerciales').click();
    await f.harness.fixture.whenStable();
    await f.enviar();

    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);
    expect(f.pestana('Identificación y contacto').getAttribute('aria-selected')).toBe('true');
    expect(f.pestana('Identificación y contacto').textContent).toContain('5 campos con error');
    expect(f.pestana('Condiciones comerciales').textContent).toContain('3 campos con error');
    expect(document.activeElement).toBe(f.raiz.querySelector('[formControlName="razonSocial"]'));
    expect(f.texto()).toContain('8 campos requieren corrección en');
  });

  it('con la primera pestaña completa lleva a Condiciones comerciales y luego envía el alta', async () => {
    const f = await crear();
    f.escribir('razonSocial', 'Cristalería del Sur S.A.');
    f.escribir('cuit', '20-12345678-6');
    const condicion = f.raiz.querySelector(
      '[formControlName="condicionTributaria"]',
    ) as HTMLSelectElement;
    condicion.selectedIndex = 1;
    condicion.dispatchEvent(new Event('change'));
    f.escribir('email', 'ventas@cristaleria.com.ar');
    f.escribir('telefono', '011 4000-1234');
    await f.enviar();

    expect(f.pestana('Condiciones comerciales').getAttribute('aria-selected')).toBe('true');
    expect(f.pestana('Identificación y contacto').textContent).toContain('Sección completa');
    expect(document.activeElement).toBe(
      f.raiz.querySelector('[formControlName="plazoEntregaDias"]'),
    );

    f.escribir('plazoEntregaDias', '7');
    f.escribir('montoMinimoCompra', '0');
    (
      f.raiz.querySelector('.formulario__checks input[type="checkbox"]') as HTMLInputElement
    ).click();
    await f.enviar();
    await esperar();

    const pedido = f.backend.expectOne((r) => r.method === 'POST' && r.url === 'proveedores');
    expect(pedido.request.body).toMatchObject({
      razonSocial: 'Cristalería del Sur S.A.',
      condicionTributaria: 'IVA',
      plazoEntregaDias: 7,
      montoMinimoCompra: 0,
      metodosPago: ['TRANSFERENCIA'],
    });
    pedido.flush({ datos: {} });
    await esperar();
  });
});
