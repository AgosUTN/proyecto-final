import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '@core/http/api-error';
import { PerfilDto } from '../data-access/models/perfil.dto';
import { ActivarAutenticador, DatosActivacion } from './activar-autenticador';
import { CambiarContrasena, DatosCambioContrasena } from './cambiar-contrasena';
import { DatosDesactivacion, DesactivarAutenticador } from './desactivar-autenticador';

const PERFIL: PerfilDto = {
  id: 1,
  nombreUsuario: 'lgomez',
  email: 'lgomez@bazar.test',
  rol: 'Vendedor',
  ultimoAcceso: '2026-11-14T14:42:00.000Z',
  autenticadorActivo: false,
  autenticadorActivoDesde: null,
};
const ENVIO = { destino: 'lg•••@bazar.test', minutosDeVigencia: 10 };

function rechazo(code: string, campo?: string): Observable<never> {
  return throwError(
    () =>
      new ApiError({
        status: 409,
        code,
        mensaje: 'x',
        ...(campo ? { campos: { [campo]: code } } : {}),
      }),
  );
}

async function crear<C, D>(componente: Type<C>, datos: D) {
  const close = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: datos },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(componente);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;

  const campo = (nombre: string) =>
    raiz.querySelector(`input[formcontrolname="${nombre}"]`) as HTMLInputElement | null;
  /** El código no usa `formControlName`: recibe el control por input. */
  const codigo = () =>
    raiz.querySelector('input[autocomplete="one-time-code"]') as HTMLInputElement;
  const escribirEn = async (input: HTMLInputElement, valor: string) => {
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const escribir = (nombre: string, valor: string) => escribirEn(campo(nombre)!, valor);
  const escribirCodigo = (valor: string) => escribirEn(codigo(), valor);
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === nombre);
  const pulsar = async (nombre: string) => {
    boton(nombre)!.click();
    await fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { raiz, close, campo, escribir, escribirCodigo, enviar, boton, pulsar, texto };
}

describe('CambiarContrasena', () => {
  function datos(cambios: Partial<DatosCambioContrasena> = {}): DatosCambioContrasena {
    return {
      autenticadorActivo: false,
      enviarCodigo: vi.fn(() => of(ENVIO)),
      cambiar: vi.fn(() => of(PERFIL)),
      ...cambios,
    };
  }

  async function completar(p: Awaited<ReturnType<typeof crear>>, repeticion = 'Clave-segura-2') {
    await p.escribir('contrasenaActual', 'Clave-segura-1');
    await p.escribir('contrasenaNueva', 'Clave-segura-2');
    await p.escribir('repeticion', repeticion);
    await p.escribirCodigo('123456');
  }

  it('envía el código por correo electrónico e informa a qué dirección', async () => {
    const d = datos();
    const p = await crear(CambiarContrasena, d);

    expect(p.boton('Usar la aplicación de autenticador')).toBeUndefined();
    await p.pulsar('Enviar código');

    expect(d.enviarCodigo).toHaveBeenCalledTimes(1);
    expect(p.texto()).toContain(
      'Se envió un código a lg•••@bazar.test. Vence a los 10 minutos y se utiliza una sola vez.',
    );
    expect(p.boton('Enviar otro código')).toBeDefined();
  });

  it('cambia la contraseña con el código del correo y cierra con el perfil', async () => {
    const d = datos();
    const p = await crear(CambiarContrasena, d);

    await completar(p);
    await p.enviar();

    expect(d.cambiar).toHaveBeenCalledWith({
      contrasenaActual: 'Clave-segura-1',
      contrasenaNueva: 'Clave-segura-2',
      codigo: '123456',
      metodo: 'CORREO',
    });
    expect(p.close).toHaveBeenCalledWith(PERFIL);
  });

  it('con la verificación en dos pasos activa, propone el código de la aplicación', async () => {
    const d = datos({ autenticadorActivo: true });
    const p = await crear(CambiarContrasena, d);

    expect(p.texto()).toContain('Código de 6 dígitos de la aplicación de autenticador.');
    await completar(p);
    await p.enviar();

    expect(d.cambiar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'APLICACION' }));
  });

  it('no envía si la repetición no coincide o falta el código', async () => {
    const d = datos();
    const p = await crear(CambiarContrasena, d);

    await completar(p, 'Clave-segura-3');
    await p.enviar();
    expect(p.texto()).toContain('Las contraseñas no coinciden.');

    await p.escribir('repeticion', 'Clave-segura-2');
    await p.escribirCodigo('12');
    await p.enviar();
    expect(p.texto()).toContain('El código tiene 6 dígitos.');

    expect(d.cambiar).not.toHaveBeenCalled();
    expect(p.close).not.toHaveBeenCalled();
  });

  it('muestra debajo de cada campo el rechazo del servidor, sin cerrar', async () => {
    const d = datos({
      cambiar: vi.fn(() => rechazo('CONTRASENA_ACTUAL_INVALIDA', 'contrasenaActual')),
    });
    const p = await crear(CambiarContrasena, d);

    await completar(p);
    await p.enviar();

    expect(p.texto()).toContain('La contraseña actual no es válida.');
    expect(p.close).not.toHaveBeenCalled();
  });

  it('informa cuando el envío del código no es posible', async () => {
    const d = datos({ enviarCodigo: vi.fn(() => rechazo('CODIGO_ENVIO_RECIENTE')) });
    const p = await crear(CambiarContrasena, d);

    await p.pulsar('Enviar código');

    expect(p.texto()).toContain('Ya se envió un código de verificación hace menos de un minuto.');
  });
});

describe('ActivarAutenticador', () => {
  const CLAVE = { qr: 'data:image/png;base64,AAAA', clave: 'JBSWY3DPEHPK3PXP' };

  function datos(cambios: Partial<DatosActivacion> = {}): DatosActivacion {
    return {
      iniciar: vi.fn(() => of(CLAVE)),
      activar: vi.fn(() => of({ ...PERFIL, autenticadorActivo: true })),
      ...cambios,
    };
  }

  it('pide la contraseña y después muestra el código QR y la clave en grupos de cuatro', async () => {
    const d = datos();
    const p = await crear(ActivarAutenticador, d);

    expect(p.raiz.querySelector('img')).toBeNull();
    await p.escribir('contrasena', 'Clave-segura-1');
    await p.enviar();

    expect(d.iniciar).toHaveBeenCalledWith('Clave-segura-1');
    expect((p.raiz.querySelector('img') as HTMLImageElement).getAttribute('src')).toBe(CLAVE.qr);
    expect(p.texto()).toContain('JBSW Y3DP EHPK 3PXP');
    expect(p.boton('Activar verificación')).toBeDefined();
  });

  it('confirma con un código de la aplicación y cierra con el perfil', async () => {
    const d = datos();
    const p = await crear(ActivarAutenticador, d);
    await p.escribir('contrasena', 'Clave-segura-1');
    await p.enviar();

    await p.escribir('codigo', '123456');
    await p.enviar();

    expect(d.activar).toHaveBeenCalledWith('123456');
    expect(p.close).toHaveBeenCalledWith({ ...PERFIL, autenticadorActivo: true });
  });

  it('una contraseña incorrecta no muestra la clave', async () => {
    const d = datos({ iniciar: vi.fn(() => rechazo('CONTRASENA_ACTUAL_INVALIDA', 'contrasena')) });
    const p = await crear(ActivarAutenticador, d);

    await p.escribir('contrasena', 'otra-clave');
    await p.enviar();

    expect(p.texto()).toContain('La contraseña actual no es válida.');
    expect(p.raiz.querySelector('img')).toBeNull();
  });

  it('un código incorrecto queda debajo del campo, sin cerrar', async () => {
    const d = datos({ activar: vi.fn(() => rechazo('CODIGO_VERIFICACION_INVALIDO', 'codigo')) });
    const p = await crear(ActivarAutenticador, d);
    await p.escribir('contrasena', 'Clave-segura-1');
    await p.enviar();

    await p.escribir('codigo', '000000');
    await p.enviar();

    expect(p.texto()).toContain('El código de verificación no es válido o venció.');
    expect(p.close).not.toHaveBeenCalled();
  });
});

describe('DesactivarAutenticador', () => {
  function datos(cambios: Partial<DatosDesactivacion> = {}): DatosDesactivacion {
    return {
      enviarCodigo: vi.fn(() => of(ENVIO)),
      desactivar: vi.fn(() => of(PERFIL)),
      ...cambios,
    };
  }

  it('desactiva con la contraseña y el código de la aplicación', async () => {
    const d = datos();
    const p = await crear(DesactivarAutenticador, d);

    await p.escribir('contrasena', 'Clave-segura-1');
    await p.escribirCodigo('123456');
    await p.enviar();

    expect(d.desactivar).toHaveBeenCalledWith({
      contrasena: 'Clave-segura-1',
      codigo: '123456',
      metodo: 'APLICACION',
    });
    expect(p.close).toHaveBeenCalledWith(PERFIL);
  });

  it('sin el teléfono, admite un código enviado por correo electrónico', async () => {
    const d = datos();
    const p = await crear(DesactivarAutenticador, d);

    await p.pulsar('Enviar un código por correo electrónico');
    expect(d.enviarCodigo).toHaveBeenCalledTimes(1);
    expect(p.texto()).toContain('Se envió un código a lg•••@bazar.test.');

    await p.escribir('contrasena', 'Clave-segura-1');
    await p.escribirCodigo('654321');
    await p.enviar();

    expect(d.desactivar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'CORREO' }));

    await p.pulsar('Usar la aplicación de autenticador');
    expect(p.texto()).toContain('Código de 6 dígitos de la aplicación de autenticador.');
  });

  it('no envía sin la contraseña', async () => {
    const d = datos();
    const p = await crear(DesactivarAutenticador, d);

    await p.escribirCodigo('123456');
    await p.enviar();

    expect(p.texto()).toContain('Campo obligatorio.');
    expect(d.desactivar).not.toHaveBeenCalled();
  });
});
