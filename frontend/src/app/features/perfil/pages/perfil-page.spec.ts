import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom, of } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DialogoService, ToastService } from '@shared/ui';
import { DatosActivacion } from '../components/activar-autenticador';
import { DatosCambioContrasena } from '../components/cambiar-contrasena';
import { DatosDesactivacion } from '../components/desactivar-autenticador';
import { PerfilDto } from '../data-access/models/perfil.dto';
import PerfilPage from './perfil-page';

/** Deja correr la navegación, los efectos y la detección de cambios sin esperar las solicitudes pendientes. */
const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function perfil(cambios: Partial<PerfilDto> = {}): PerfilDto {
  return {
    id: 1,
    nombreUsuario: 'lgomez',
    email: 'lgomez@bazar.test',
    rol: 'Vendedor',
    ultimoAcceso: '2026-11-14T14:42:00.000Z',
    autenticadorActivo: false,
    autenticadorActivoDesde: null,
    ...cambios,
  };
}

/** `resultado`: perfil con el que cierra el drawer que abra la página. */
async function crear(datos: PerfilDto | null = perfil(), resultado: PerfilDto = perfil()) {
  const abrirDrawer = vi.fn((_componente: unknown, _opciones: { data: unknown }) => ({
    closed: of(resultado),
  }));
  const exito = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'perfil', component: PerfilPage }]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { autenticado: () => true, limpiar: () => undefined } },
      { provide: DialogoService, useValue: { abrirDrawer } },
      { provide: ToastService, useValue: { exito } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/perfil');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const responder = async (respuesta: PerfilDto | null = datos) => {
    const solicitud = backend.expectOne('auth/perfil');
    if (respuesta) solicitud.flush({ datos: respuesta });
    else {
      solicitud.flush(
        { status: 500, code: 'ERROR_INTERNO', mensaje: 'x' },
        { status: 500, statusText: 'Error' },
      );
    }
    await esperar();
  };
  await responder();

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === nombre);
  const pulsar = async (nombre: string) => {
    boton(nombre)!.click();
    await esperar();
  };
  /** Datos que la página entregó al último drawer abierto. */
  const datosDelDrawer = <T>() => abrirDrawer.mock.calls.at(-1)![1].data as T;
  return { backend, responder, texto, boton, pulsar, abrirDrawer, datosDelDrawer, exito };
}

describe('PerfilPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra los datos de la cuenta y la verificación en dos pasos inactiva', async () => {
    const p = await crear();

    expect(p.texto()).toContain(
      'Cuenta «lgomez», con el rol Vendedor. El inicio de sesión solicita solo la contraseña.',
    );
    expect(p.texto()).toContain('lgomez@bazar.test');
    expect(p.texto()).toContain('14/11/2026');
    expect(p.texto()).toContain('Inactiva');
    expect(p.boton('Activar verificación en dos pasos')).toBeDefined();
    expect(p.boton('Desactivar verificación')).toBeUndefined();
  });

  it('con la verificación activa, muestra desde cuándo y permite desactivarla', async () => {
    const p = await crear(
      perfil({ autenticadorActivo: true, autenticadorActivoDesde: '2026-12-01T12:00:00.000Z' }),
    );

    expect(p.texto()).toContain('un código de la aplicación de autenticador');
    expect(p.texto()).toContain('Activa');
    expect(p.texto()).toContain('01/12/2026');
    expect(p.boton('Desactivar verificación')).toBeDefined();
    expect(p.boton('Activar verificación en dos pasos')).toBeUndefined();
  });

  it('cambia la contraseña con las llamadas de la API y confirma con una notificación', async () => {
    const p = await crear();

    await p.pulsar('Cambiar contraseña');
    const datos = p.datosDelDrawer<DatosCambioContrasena>();
    expect(datos.autenticadorActivo).toBe(false);

    const envio = firstValueFrom(datos.enviarCodigo());
    p.backend
      .expectOne({ method: 'POST', url: 'auth/contrasena/enviar-codigo' })
      .flush({ datos: { destino: 'lg•••@bazar.test', minutosDeVigencia: 10 } });
    expect((await envio).destino).toBe('lg•••@bazar.test');

    const dto = {
      contrasenaActual: 'Clave-segura-1',
      contrasenaNueva: 'Clave-segura-2',
      codigo: '123456',
      metodo: 'CORREO' as const,
    };
    const cambio = firstValueFrom(datos.cambiar(dto));
    const solicitud = p.backend.expectOne({ method: 'POST', url: 'auth/contrasena' });
    expect(solicitud.request.body).toEqual(dto);
    solicitud.flush({ datos: perfil() });
    await cambio;

    expect(p.exito).toHaveBeenCalledWith('Contraseña cambiada.');
  });

  it('activa la verificación y muestra el estado nuevo sin volver a consultar el perfil', async () => {
    const activo = perfil({
      autenticadorActivo: true,
      autenticadorActivoDesde: '2026-12-07T15:00:00.000Z',
    });
    const p = await crear(perfil(), activo);

    await p.pulsar('Activar verificación en dos pasos');
    const datos = p.datosDelDrawer<DatosActivacion>();

    const inicio = firstValueFrom(datos.iniciar('Clave-segura-1'));
    const solicitudInicio = p.backend.expectOne({
      method: 'POST',
      url: 'auth/autenticador/iniciar',
    });
    expect(solicitudInicio.request.body).toEqual({ contrasena: 'Clave-segura-1' });
    solicitudInicio.flush({
      datos: { qr: 'data:image/png;base64,AAAA', clave: 'JBSWY3DPEHPK3PXP' },
    });
    expect((await inicio).clave).toBe('JBSWY3DPEHPK3PXP');

    const activacion = firstValueFrom(datos.activar('123456'));
    const solicitud = p.backend.expectOne({ method: 'POST', url: 'auth/autenticador/activar' });
    expect(solicitud.request.body).toEqual({ codigo: '123456' });
    solicitud.flush({ datos: activo });
    await activacion;

    expect(p.exito).toHaveBeenCalledWith('Verificación en dos pasos activada.');
    expect(p.texto()).toContain('07/12/2026');
    expect(p.boton('Desactivar verificación')).toBeDefined();
  });

  it('desactiva la verificación con la contraseña y un código', async () => {
    const activo = perfil({
      autenticadorActivo: true,
      autenticadorActivoDesde: '2026-12-01T12:00:00.000Z',
    });
    const p = await crear(activo, perfil());

    await p.pulsar('Desactivar verificación');
    const datos = p.datosDelDrawer<DatosDesactivacion>();

    const envio = firstValueFrom(datos.enviarCodigo());
    p.backend
      .expectOne({ method: 'POST', url: 'auth/autenticador/enviar-codigo' })
      .flush({ datos: { destino: 'lg•••@bazar.test', minutosDeVigencia: 10 } });
    await envio;

    const dto = { contrasena: 'Clave-segura-1', codigo: '123456', metodo: 'APLICACION' as const };
    const baja = firstValueFrom(datos.desactivar(dto));
    const solicitud = p.backend.expectOne({ method: 'POST', url: 'auth/autenticador/desactivar' });
    expect(solicitud.request.body).toEqual(dto);
    solicitud.flush({ datos: perfil() });
    await baja;

    expect(p.exito).toHaveBeenCalledWith('Verificación en dos pasos desactivada.');
    expect(p.boton('Activar verificación en dos pasos')).toBeDefined();
  });

  it('ante una falla de la carga, permite reintentar', async () => {
    const p = await crear(null);

    expect(p.texto()).toContain('No fue posible cargar los datos de la cuenta');
    expect(p.boton('Cambiar contraseña')).toBeUndefined();

    await p.pulsar('Reintentar');
    await p.responder(perfil());

    expect(p.texto()).toContain('lgomez@bazar.test');
  });
});
