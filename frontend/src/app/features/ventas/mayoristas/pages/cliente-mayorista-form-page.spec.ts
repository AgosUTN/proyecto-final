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
import ClienteMayoristaFormPage from './cliente-mayorista-form-page';

@Component({ template: '' })
class Vacio {}

const esperar = () => new Promise((r) => setTimeout(r, 0));

const DIRECCION = {
  calle: 'Av. Corrientes',
  numero: '1234',
  piso: null,
  departamento: null,
  codigoPostal: '1043',
  localidad: 'Buenos Aires',
  provincia: 'CIUDAD_AUTONOMA_DE_BUENOS_AIRES',
};

const CLIENTE = {
  id: 5,
  razonSocial: 'Regalería del Centro S.R.L.',
  cuit: '30712345678',
  limiteCredito: 250000,
  plazoPagoDefault: 30,
  localidadEntrega: 'Buenos Aires',
  provinciaEntrega: 'CIUDAD_AUTONOMA_DE_BUENOS_AIRES',
  activo: true,
  emailFacturacion: 'compras@regaleria.com.ar',
  telefono: '011 4000-5678',
  direccionFiscal: DIRECCION,
  direccionEntrega: DIRECCION,
  condicionIva: 'RESPONSABLE_INSCRIPTO',
  usuario: null,
};

/**
 * Crea el alta (o la página de `url`) en escritorio o en teléfono (debajo de 640 px). Con `administraUsuarios`, la
 * sesión tiene todos los permisos y el formulario ofrece la cuenta de acceso; con `permisos`, solo esos.
 */
async function crear(
  telefono = false,
  administraUsuarios = false,
  url = '/ventas/mayoristas/nuevo',
  permisos: Permiso[] | null = null,
) {
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/mayoristas', component: Vacio },
          { path: 'ventas/mayoristas/nuevo', component: ClienteMayoristaFormPage },
          {
            path: 'ventas/mayoristas/:id/ver',
            component: ClienteMayoristaFormPage,
            data: { modo: 'lectura' },
          },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      ...(permisos
        ? [{ provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } }]
        : []),
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
      ...(administraUsuarios ? [{ provide: AuthStore, useValue: { puede: () => true } }] : []),
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  // Con la consulta de usuarios o del cliente pendiente, la aplicación no queda estable: se espera un turno
  await (administraUsuarios || url.includes('/5/') ? esperar() : harness.fixture.whenStable());
  if (url.includes('/5/')) {
    backend.expectOne('clientes-mayoristas/5').flush({ datos: CLIENTE });
    await esperar();
    await harness.fixture.whenStable();
  }
  const raiz = harness.routeNativeElement as HTMLElement;

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const pestana = (nombre: string) =>
    [...raiz.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((p) =>
      p.textContent?.includes(nombre),
    )!;
  const control = (nombre: string) =>
    raiz.querySelector(`[formControlName="${nombre}"]`) as HTMLInputElement;
  const escribir = (campo: HTMLInputElement, valor: string) => {
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  };
  return { harness, backend, raiz, texto, pestana, control, escribir, enviar };
}

/** Campos de una dirección: la fiscal es la primera grilla y la de entrega, la segunda. */
function camposDireccion(raiz: HTMLElement, indice: 0 | 1) {
  const bloque = raiz.querySelectorAll('.bloque-formulario')[indice] as HTMLElement;
  return (nombre: string) =>
    bloque.querySelector(`[formControlName="${nombre}"]`) as HTMLInputElement & HTMLSelectElement;
}

describe('Formulario de cliente mayorista', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('en escritorio muestra todas las secciones con su título, sin pestañas', async () => {
    const f = await crear();
    expect(f.raiz.querySelector('[role="tablist"]')).toBeNull();
    const titulos = [...f.raiz.querySelectorAll('.bloque-formulario__titulo')].map((t) =>
      t.textContent?.trim(),
    );
    expect(titulos).toEqual([
      'Identificación y contacto',
      'Condiciones comerciales y acceso',
      'Dirección fiscal',
      'Dirección de entrega',
    ]);
    expect(f.texto()).not.toContain('Sección siguiente');
  });

  it('informa un dígito verificador incorrecto del CUIT sin enviar el formulario', async () => {
    const f = await crear();
    f.escribir(f.control('cuit'), '20-12345678-7');
    f.control('cuit').dispatchEvent(new Event('blur'));
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('El dígito verificador del CUIT no es válido. Revisar el número.');
  });

  it('sin completar no envía, cuenta cada campo de las direcciones y enfoca la razón social', async () => {
    const f = await crear();
    await f.enviar();

    expect(f.backend.match((r) => r.method === 'POST')).toHaveLength(0);
    expect(f.texto()).toContain(
      '17 campos requieren corrección en Identificación, Condiciones y Direcciones.',
    );
    expect(document.activeElement).toBe(f.control('razonSocial'));
  });

  it('en teléfono recorre tres pestañas e indica los errores de cada una', async () => {
    const f = await crear(true);
    expect(f.pestana('Identificación').getAttribute('aria-selected')).toBe('true');
    f.pestana('Direcciones').click();
    await f.harness.fixture.whenStable();
    await f.enviar();

    expect(f.pestana('Identificación').getAttribute('aria-selected')).toBe('true');
    expect(f.pestana('Identificación').textContent).toContain('5 campos con error');
    expect(f.pestana('Condiciones').textContent).toContain('2 campos con error');
    expect(f.pestana('Direcciones').textContent).toContain('10 campos con error');
    expect(f.texto()).toContain('Sección siguiente');
  });

  it('copia la dirección fiscal en la de entrega y envía el alta completa', async () => {
    const f = await crear();
    f.escribir(f.control('razonSocial'), 'Distribuidora del Centro S.R.L.');
    f.escribir(f.control('cuit'), '20-12345678-6');
    const condicion = f.control('condicionIva') as unknown as HTMLSelectElement;
    condicion.selectedIndex = 2;
    condicion.dispatchEvent(new Event('change'));
    f.escribir(f.control('telefono'), '0351 422-8100');
    f.escribir(f.control('emailFacturacion'), 'facturacion@distcentro.com.ar');
    f.escribir(f.control('limiteCredito'), '2500000');
    f.escribir(f.control('plazoPagoDefault'), '30');

    const fiscal = camposDireccion(f.raiz, 0);
    f.escribir(fiscal('calle'), 'Av. Colón');
    f.escribir(fiscal('numero'), '1250');
    f.escribir(fiscal('codigoPostal'), 'X5000ABC');
    f.escribir(fiscal('localidad'), 'Córdoba');
    fiscal('provincia').selectedIndex = 1;
    fiscal('provincia').dispatchEvent(new Event('change'));
    const copiar = [...f.raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Copiar la dirección fiscal'),
    )!;
    copiar.click();
    await f.enviar();
    await esperar();

    const pedido = f.backend.expectOne(
      (r) => r.method === 'POST' && r.url === 'clientes-mayoristas',
    );
    expect(pedido.request.body).toMatchObject({
      razonSocial: 'Distribuidora del Centro S.R.L.',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      limiteCredito: 2500000,
      plazoPagoDefault: 30,
      usuarioId: null,
      direccionFiscal: { calle: 'Av. Colón', piso: null, departamento: null },
      direccionEntrega: { calle: 'Av. Colón', numero: '1250', codigoPostal: 'X5000ABC' },
    });
    pedido.flush({ datos: {} });
    await esperar();
  });

  it('ofrece como cuenta de acceso los usuarios disponibles que informa la API', async () => {
    const f = await crear(false, true);
    const campo = f.raiz.querySelector<HTMLInputElement>(
      'app-selector-referencia [role="combobox"]',
    )!;
    f.escribir(campo, 'lit');
    await new Promise((r) => setTimeout(r, 350));

    const pedidos = f.backend.match((r) => r.url === 'clientes-mayoristas/usuarios-disponibles');
    expect(pedidos.map((p) => p.request.params.get('q'))).toEqual(['', 'lit']);
    for (const pedido of pedidos) {
      expect(pedido.request.params.get('orden')).toBe('nombreUsuario');
      pedido.flush({
        datos: [{ id: 9, nombreUsuario: 'litoral', email: 'litoral@prueba.test' }],
        total: 1,
        pagina: 1,
        tamanio: 5,
      });
    }
    await esperar();
    f.backend.expectNone((r) => r.url === 'usuarios');
  });

  it('en :id/ver muestra la ficha en solo lectura con el límite y el plazo formateados', async () => {
    const f = await crear(false, false, '/ventas/mayoristas/5/ver', ['mayoristas:administrar']);
    expect(f.raiz.querySelector('h1')?.textContent).toContain('Regalería del Centro S.R.L.');
    expect(f.raiz.querySelector('form')?.classList).toContain('formulario--lectura');
    expect(f.control('razonSocial').disabled).toBe(true);
    const valores = [...f.raiz.querySelectorAll('.input--lectura')].map((v) =>
      v.textContent?.trim(),
    );
    expect(valores).toEqual(['$250.000', '30 días']);
    expect(f.texto()).not.toContain('Copiar la dirección fiscal');
    expect(f.texto()).not.toContain('requiere el permiso para administrar usuarios');
    const acciones = [...f.raiz.querySelectorAll('.barra-acciones a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(acciones).toEqual(['Volver', 'Editar cliente mayorista']);
  });
});
