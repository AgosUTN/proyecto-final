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
import RolFormPage from './rol-form-page';

@Component({ template: '' })
class Vacio {}

const ROL = {
  id: 3,
  nombre: 'Vendedor',
  cantidadPermisos: 2,
  usuariosActivos: 4,
  activo: true,
  descripcion: 'Registra ventas en el mostrador.',
  permisos: ['ventas:registrar', 'stock:leer'],
};

/** Crea el alta (o la página de `url`); las pestañas solo aparecen en teléfono (debajo de 640 px). */
async function crear(
  telefono = true,
  url = '/config/usuarios/roles/nuevo',
  permisos: Permiso[] = ['usuarios:administrar'],
) {
  const actualizarPermisos = vi.fn().mockResolvedValue(undefined);
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: telefono, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'config/usuarios/roles', component: Vacio },
          { path: 'config/usuarios/roles/nuevo', component: RolFormPage },
          { path: 'config/usuarios/roles/:id', component: RolFormPage },
          {
            path: 'config/usuarios/roles/:id/ver',
            component: RolFormPage,
            data: { modo: 'lectura' },
          },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: AuthStore,
        useValue: { puede: (p: Permiso) => permisos.includes(p), actualizarPermisos },
      },
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  // La consulta del rol se responde antes de esperar la estabilidad: una solicitud pendiente la demora
  await new Promise((r) => setTimeout(r, 0));
  if (/\/3(\/|$)/.test(url)) {
    backend.expectOne('roles/3').flush({ datos: ROL });
    await new Promise((r) => setTimeout(r, 0));
  }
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
  return { harness, backend, raiz, pestana, escribir, enviar, actualizarPermisos };
}

describe('Formulario de rol', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('al guardar un rol, la sesión toma los permisos nuevos sin volver a ingresar', async () => {
    const f = await crear(false, '/config/usuarios/roles/3');
    await f.enviar();
    expect(f.actualizarPermisos).not.toHaveBeenCalled();
    f.backend.expectOne((r) => r.method === 'PUT').flush({ datos: ROL });
    expect(f.actualizarPermisos).toHaveBeenCalledOnce();
  });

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

  it('en :id/ver muestra solo los módulos con permisos otorgados, sin «Seleccionar todos»', async () => {
    const f = await crear(false, '/config/usuarios/roles/3/ver');
    expect(f.raiz.querySelector('h1')?.textContent).toContain('Vendedor');
    expect(f.raiz.querySelector('form')?.classList).toContain('formulario--lectura');
    const marcados = [...f.raiz.querySelectorAll<HTMLInputElement>('.permisos__lista input')];
    expect(marcados.every((c) => c.disabled)).toBe(true);
    expect(marcados.filter((c) => c.checked)).toHaveLength(2);
    expect(f.raiz.querySelectorAll('.permisos__grupo').length).toBe(2);
    expect(f.raiz.textContent).not.toContain('Seleccionar todos');
    expect(f.raiz.textContent).toContain('2 de');
    const acciones = [...f.raiz.querySelectorAll('.barra-acciones a')].map((a) =>
      a.textContent?.trim(),
    );
    expect(acciones).toEqual(['Volver', 'Editar rol']);
  });

  it('ofrece en Compras los permisos de aprobar diferencias de tolerancia y registrar compras sin orden', async () => {
    const f = await crear(false);
    const compras = [...f.raiz.querySelectorAll('.permisos__grupo')].find((g) =>
      g.querySelector('legend')?.textContent?.includes('Compras'),
    )!;
    const texto = compras.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(texto).toContain('Aprobar diferencias de tolerancia');
    expect(texto).toContain(
      'Registro de remitos y facturas que superan una tolerancia de compra, con un motivo.',
    );
    expect(texto).toContain('Registrar compras sin orden');
    expect(texto).toContain('Registro de remitos y facturas que no tienen orden de compra.');

    f.escribir('nombre', 'Administrativo');
    f.escribir('descripcion', 'Compras, pagos y documentos.');
    const casilla = [...compras.querySelectorAll('label.check')]
      .find((l) => l.textContent?.includes('Aprobar diferencias de tolerancia'))!
      .querySelector('input') as HTMLInputElement;
    casilla.click();
    await f.enviar();

    const pedido = f.backend.expectOne((r) => r.method === 'POST' && r.url === 'roles');
    expect(pedido.request.body.permisos).toEqual(['compras:aprobar-tolerancia']);
    pedido.flush({ datos: { ...ROL, id: 9, permisos: ['compras:aprobar-tolerancia'] } });
    await f.harness.fixture.whenStable();
  });
});
