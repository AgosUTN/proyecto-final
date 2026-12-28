import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { ApiError } from '@core/http/api-error';
import LoginPage from './login-page';

const CODIGO_INVALIDO = new ApiError({
  status: 409,
  code: 'CODIGO_VERIFICACION_INVALIDO',
  mensaje: 'x',
  campos: { codigo: 'CODIGO_VERIFICACION_INVALIDO' },
});
const VERIFICACION_VENCIDA = new ApiError({
  status: 401,
  code: 'VERIFICACION_VENCIDA',
  mensaje: 'x',
});

/** `segundoPaso`: el usuario tiene activa la verificación en dos pasos. */
async function crear(segundoPaso: boolean) {
  const auth = {
    iniciarSesion: vi.fn(async () => segundoPaso),
    verificarInicio: vi.fn(async () => undefined),
    enviarCodigoDeInicio: vi.fn(async () => ({
      destino: 'ad•••@bazar.test',
      minutosDeVigencia: 10,
    })),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: AuthStore, useValue: auth }],
  });
  const navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(LoginPage);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;

  const escribir = async (campo: string, valor: string) => {
    const input = raiz.querySelector(`input[formcontrolname="${campo}"]`) as HTMLInputElement;
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const pulsar = async (nombre: string) => {
    const boton = [...raiz.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === nombre,
    );
    boton!.click();
    await fixture.whenStable();
  };
  const ingresar = async () => {
    await escribir('nombreUsuario', 'admin');
    await escribir('contrasena', 'Clave-segura-1');
    await enviar();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const campo = (nombre: string) => raiz.querySelector(`input[formcontrolname="${nombre}"]`);
  return { auth, navegar, escribir, enviar, pulsar, ingresar, texto, campo };
}

describe('Inicio de sesión', () => {
  it('sin verificación en dos pasos, ingresa con el nombre de usuario y la contraseña', async () => {
    const p = await crear(false);
    await p.ingresar();

    expect(p.auth.iniciarSesion).toHaveBeenCalledWith({
      nombreUsuario: 'admin',
      contrasena: 'Clave-segura-1',
    });
    expect(p.navegar).toHaveBeenCalledWith('/panel');
  });

  it('con la verificación activa, pide el código de la aplicación antes de ingresar', async () => {
    const p = await crear(true);
    await p.ingresar();

    expect(p.navegar).not.toHaveBeenCalled();
    expect(p.texto()).toContain('Verificación en dos pasos');
    expect(p.texto()).toContain(
      'Ingresar el código de 6 dígitos de la aplicación de autenticador.',
    );
    expect(p.campo('contrasena')).toBeNull();

    await p.escribir('codigo', '123456');
    await p.enviar();

    expect(p.auth.verificarInicio).toHaveBeenCalledWith({ codigo: '123456', metodo: 'APLICACION' });
    expect(p.navegar).toHaveBeenCalledWith('/panel');
  });

  it('no envía un código que no tiene 6 dígitos', async () => {
    const p = await crear(true);
    await p.ingresar();

    await p.escribir('codigo', '12345');
    await p.enviar();

    expect(p.texto()).toContain('El código tiene 6 dígitos.');
    expect(p.auth.verificarInicio).not.toHaveBeenCalled();
  });

  it('muestra debajo del campo el rechazo de un código incorrecto', async () => {
    const p = await crear(true);
    p.auth.verificarInicio.mockRejectedValueOnce(CODIGO_INVALIDO);
    await p.ingresar();

    await p.escribir('codigo', '000000');
    await p.enviar();

    expect(p.texto()).toContain('El código de verificación no es válido o venció.');
    expect(p.navegar).not.toHaveBeenCalled();
  });

  it('envía un código por correo electrónico como alternativa y lo verifica con ese método', async () => {
    const p = await crear(true);
    await p.ingresar();

    await p.pulsar('Enviar un código por correo electrónico');

    expect(p.auth.enviarCodigoDeInicio).toHaveBeenCalledTimes(1);
    expect(p.texto()).toContain(
      'Se envió un código de 6 dígitos a ad•••@bazar.test. Vence a los 10 minutos.',
    );

    await p.escribir('codigo', '654321');
    await p.enviar();

    expect(p.auth.verificarInicio).toHaveBeenCalledWith({ codigo: '654321', metodo: 'CORREO' });
  });

  it('vuelve al primer paso cuando la verificación venció', async () => {
    const p = await crear(true);
    p.auth.verificarInicio.mockRejectedValueOnce(VERIFICACION_VENCIDA);
    await p.ingresar();

    await p.escribir('codigo', '123456');
    await p.enviar();

    expect(p.campo('contrasena')).not.toBeNull();
    expect(p.texto()).toContain('La verificación del inicio de sesión venció.');
  });

  it('«Volver» regresa al nombre de usuario y la contraseña', async () => {
    const p = await crear(true);
    await p.ingresar();

    await p.pulsar('Volver');

    expect(p.texto()).toContain('Iniciar sesión');
    expect(p.campo('codigo')).toBeNull();
  });
});
