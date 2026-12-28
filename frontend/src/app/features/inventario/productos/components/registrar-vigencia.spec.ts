import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '@core/http/api-error';
import { ProductoDetalleDto } from '../data-access/models/producto-detalle.dto';
import { DatosVigencia, RegistrarVigencia } from './registrar-vigencia';

const PRODUCTO = { id: 7, nombre: 'Copa de vino' } as ProductoDetalleDto;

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

async function crear(registrar: DatosVigencia['registrar']) {
  const close = vi.fn();
  const datos: DatosVigencia = {
    tipo: 'precio',
    producto: 'Copa de vino',
    vigente: { valor: 6000, desde: '2026-11-01T03:00:00.000Z' },
    registrar,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: datos },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(RegistrarVigencia);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;

  const campo = (nombre: string) =>
    raiz.querySelector(`input[formcontrolname="${nombre}"]`) as HTMLInputElement;
  const escribir = async (nombre: string, valor: string) => {
    campo(nombre).value = valor;
    campo(nombre).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { raiz, close, escribir, enviar, texto };
}

describe('RegistrarVigencia', () => {
  it('CUU9.2: registra el precio con su fecha de vigencia y cierra con el producto actualizado', async () => {
    const registrar = vi.fn(() => of(PRODUCTO));
    const { escribir, enviar, close } = await crear(registrar);

    await escribir('valor', '7500');
    await escribir('fecha', '2026-12-20');
    await enviar();

    expect(registrar).toHaveBeenCalledWith({ valor: 7500, desde: '2026-12-20T00:00:00-03:00' });
    expect(close).toHaveBeenCalledWith(PRODUCTO);
  });

  it('informa en el campo una fecha de vigencia que ya tiene un registro, sin cerrar el drawer', async () => {
    const registrar = vi
      .fn()
      .mockReturnValueOnce(rechazo('PRODUCTO_VIGENCIA_DUPLICADA', 'desde'))
      .mockReturnValueOnce(of(PRODUCTO));
    const { escribir, enviar, close, texto, raiz } = await crear(registrar);

    await escribir('valor', '7500');
    await escribir('fecha', '2026-12-20');
    await enviar();

    expect(texto()).toContain('Ya existe un registro con esa fecha de vigencia.');
    expect(raiz.querySelector('app-alerta')).toBeNull();
    expect(close).not.toHaveBeenCalled();
    // Lo cargado se conserva
    expect((raiz.querySelector('input[formcontrolname="valor"]') as HTMLInputElement).value).toBe(
      '7500',
    );

    // Con otra fecha el aviso deja de mostrarse y el registro se completa
    await escribir('fecha', '2026-12-21');
    expect(texto()).not.toContain('Ya existe un registro');
    await enviar();
    expect(close).toHaveBeenCalledWith(PRODUCTO);
  });

  it('informa en el drawer cualquier otro rechazo de la API', async () => {
    const { escribir, enviar, close, raiz } = await crear(() => rechazo('SIN_CONEXION'));

    await escribir('valor', '7500');
    await enviar();

    expect(raiz.querySelector('app-alerta')?.textContent).toContain('El precio no se registró.');
    expect(close).not.toHaveBeenCalled();
  });
});
