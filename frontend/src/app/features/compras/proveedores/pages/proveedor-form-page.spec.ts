import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { BehaviorSubject } from 'rxjs';
import ProveedorFormPage from './proveedor-form-page';

@Component({ template: '' })
class Vacio {}

const esperar = () => new Promise((r) => setTimeout(r, 0));

const PROVEEDOR = {
  id: 4,
  razonSocial: 'Cristalería del Sur S.A.',
  cuit: '20123456786',
  condicionTributaria: 'IVA',
  plazoEntregaDias: 7,
  montoMinimoCompra: 150000,
  activo: true,
  email: 'ventas@cristaleria.com.ar',
  telefono: '011 4000-1234',
  metodosPago: ['TRANSFERENCIA'],
  tasaInteresMoraAnual: 3.5,
  condicionPagoHabitual: { id: 2, nombre: '30 días fecha factura' },
};

/** Crea el alta (o la página de `url`); las pestañas solo aparecen en teléfono (debajo de 640 px). */
async function crear(
  telefono = true,
  url = '/compras/proveedores/nuevo',
  permisos: Permiso[] = ['proveedores:gestionar'],
) {
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'compras/proveedores', component: Vacio },
          { path: 'compras/proveedores/nuevo', component: ProveedorFormPage },
          {
            path: 'compras/proveedores/:id/ver',
            component: ProveedorFormPage,
            data: { modo: 'lectura' },
          },
          { path: 'compras/proveedores/:id', component: ProveedorFormPage },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  // Con la consulta del proveedor pendiente, la aplicación no queda estable: se espera un turno
  await (url.includes('/4') ? esperar() : harness.fixture.whenStable());
  if (url.includes('/4')) {
    backend.expectOne('proveedores/4').flush({ datos: PROVEEDOR });
    await esperar();
    await harness.fixture.whenStable();
  }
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
      tasaInteresMoraAnual: 0,
      condicionPagoHabitualId: null,
      metodosPago: ['TRANSFERENCIA'],
    });
    pedido.flush({ datos: {} });
    await esperar();
  });

  it('en :id/ver muestra la ficha en solo lectura con el nombre, el sello y las cifras formateadas', async () => {
    const f = await crear(false, '/compras/proveedores/4/ver');
    expect(f.raiz.querySelector('h1')?.textContent).toContain('Cristalería del Sur S.A.');
    expect(f.raiz.querySelector('.sello')?.textContent).toContain('Activo');
    expect(f.raiz.querySelector('form')?.classList).toContain('formulario--lectura');
    expect(
      (f.raiz.querySelector('[formControlName="razonSocial"]') as HTMLInputElement).disabled,
    ).toBe(true);
    const lecturas = [...f.raiz.querySelectorAll('.input--lectura')].map((v) =>
      v.textContent?.trim(),
    );
    expect(lecturas).toEqual(['7 días', '$150.000', '3,5 %']);
    const condicion = f.raiz.querySelector(
      'app-selector-referencia[formControlName="condicionPagoHabitualId"] input',
    ) as HTMLInputElement;
    expect(condicion.value).toBe('30 días fecha factura');
    expect(condicion.disabled).toBe(true);

    const acciones = [...f.raiz.querySelectorAll('.barra-acciones a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(acciones).toEqual(['Volver', 'Editar proveedor']);
    expect(f.texto()).not.toContain('Guardar cambios');
  });

  it('en :id/ver sin permiso de edición no ofrece «Editar proveedor»', async () => {
    const f = await crear(false, '/compras/proveedores/4/ver', ['productos:leer']);
    expect(f.texto()).toContain('Volver');
    expect(f.texto()).not.toContain('Editar proveedor');
  });

  it('en la edición conserva la condición habitual y la tasa de mora, y las envía al guardar', async () => {
    const f = await crear(false, '/compras/proveedores/4', [
      'proveedores:gestionar',
      'compras:gestionar',
    ]);
    const condicion = f.raiz.querySelector(
      'app-selector-referencia[formControlName="condicionPagoHabitualId"] input',
    ) as HTMLInputElement;
    expect(condicion.value).toBe('30 días fecha factura');
    expect(
      f.raiz.querySelector('[aria-label="Buscar en la lista completa de condiciones de pago"]'),
    ).not.toBeNull();
    expect(
      (f.raiz.querySelector('[formControlName="tasaInteresMoraAnual"]') as HTMLInputElement).value,
    ).toBe('3.5');

    await f.enviar();
    await esperar();
    const pedido = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'proveedores/4');
    expect(pedido.request.body).toMatchObject({
      tasaInteresMoraAnual: 3.5,
      condicionPagoHabitualId: 2,
    });
    pedido.flush({ datos: PROVEEDOR });
    await esperar();
  });

  it('sin compras:gestionar muestra la condición habitual sin permitir cambiarla', async () => {
    const f = await crear(false, '/compras/proveedores/4');
    expect(
      f.raiz.querySelector('[aria-label="Buscar en la lista completa de condiciones de pago"]'),
    ).toBeNull();
    expect(f.texto()).toContain('Su modificación requiere el permiso para gestionar compras.');
  });

  it('valida la tasa de mora entre 0 y 100 con hasta dos decimales', async () => {
    const f = await crear(false);
    f.escribir('tasaInteresMoraAnual', '120');
    const tasa = f.raiz.querySelector(
      '[formControlName="tasaInteresMoraAnual"]',
    ) as HTMLInputElement;
    tasa.dispatchEvent(new Event('blur'));
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('El valor máximo es 100.');
  });
});
