import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { DialogoService, ToastService } from '@shared/ui';
import { UsuarioFilaDto } from '../data-access/models/usuario-fila.dto';
import UsuariosPage from './usuarios-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const USUARIOS: UsuarioFilaDto[] = [
  {
    id: 1,
    nombreUsuario: 'admin',
    email: 'admin@bazar.test',
    rolId: 1,
    rol: 'Administrador',
    activo: true,
    ultimoAcceso: '2026-11-14T14:42:00.000Z',
    autenticadorActivo: false,
  },
  {
    id: 2,
    nombreUsuario: 'lgomez',
    email: 'lgomez@bazar.test',
    rolId: 2,
    rol: 'Vendedor',
    activo: true,
    ultimoAcceso: null,
    autenticadorActivo: true,
  },
];

async function crear(confirma = true) {
  const confirmar = vi.fn(() => of(confirma));
  const exito = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'config/usuarios', component: UsuariosPage },
        { path: 'config/usuarios/:id', component: Vacio },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { usuario: () => ({ id: 1 }) } },
      { provide: DialogoService, useValue: { confirmar } },
      { provide: ToastService, useValue: { exito } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/config/usuarios');
  const raiz = harness.routeNativeElement as HTMLElement;

  /** Responde las solicitudes pendientes del listado de usuarios y del filtro de roles. */
  const responder = async (datos = USUARIOS) => {
    for (const req of backend.match((r) => r.url === 'usuarios'))
      req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    for (const req of backend.match((r) => r.url === 'roles'))
      req.flush({ datos: [], total: 0, pagina: 1, tamanio: 100 });
    await esperar();
    await harness.fixture.whenStable();
  };
  await responder();

  const filas = () => [...raiz.querySelectorAll('tbody tr')].map((f) => f.textContent ?? '');
  /** Abre el menú de la fila. El menú del CDK se abre en un overlay, fuera de la página. */
  const opciones = async (usuario: string) => {
    (raiz.querySelector(`[aria-label="Acciones de ${usuario}"]`) as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    return [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')];
  };
  const accion = async (usuario: string, etiqueta: string) => {
    const opcion = (await opciones(usuario)).find((b) => b.textContent?.trim() === etiqueta);
    opcion!.click();
    await esperar();
  };
  return { backend, raiz, responder, filas, opciones, accion, confirmar, exito };
}

describe('Listado de usuarios', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra qué usuarios tienen activa la verificación en dos pasos', async () => {
    const p = await crear();

    expect(p.filas()[0]).toContain('Inactiva');
    expect(p.filas()[1]).toContain('Activa');
  });

  it('no ofrece desactivar la verificación a quien no la tiene activa', async () => {
    const p = await crear();

    const etiquetas = (await p.opciones('admin')).map((b) => b.textContent?.trim());

    expect(etiquetas).toContain('Restablecer contraseña');
    expect(etiquetas).not.toContain('Desactivar verificación en dos pasos');
  });

  it('desactiva la verificación de un usuario después de confirmar y recarga el listado', async () => {
    const p = await crear();

    await p.accion('lgomez', 'Desactivar verificación en dos pasos');

    expect(p.confirmar).toHaveBeenCalledWith(
      expect.objectContaining({
        titulo: 'Desactivar verificación en dos pasos',
        accion: 'Desactivar verificación',
      }),
    );
    p.backend
      .expectOne({ method: 'POST', url: 'usuarios/2/desactivar-autenticador' })
      .flush({ datos: { ...USUARIOS[1], autenticadorActivo: false } });
    await esperar();

    expect(p.exito).toHaveBeenCalledWith('Verificación en dos pasos desactivada.');
    await p.responder(USUARIOS.map((u) => ({ ...u, autenticadorActivo: false })));
    expect(p.filas()[1]).toContain('Inactiva');
  });

  it('sin la confirmación, no llama a la API', async () => {
    const p = await crear(false);

    await p.accion('lgomez', 'Desactivar verificación en dos pasos');

    p.backend.expectNone('usuarios/2/desactivar-autenticador');
    expect(p.exito).not.toHaveBeenCalled();
  });
});
