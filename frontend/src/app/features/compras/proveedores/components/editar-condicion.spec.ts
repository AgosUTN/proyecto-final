import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '@core/http/api-error';
import {
  CondicionPagoDetalleDto,
  CondicionPagoFilaDto,
} from '../data-access/models/condicion-pago.dto';
import { EditarCondicion } from './editar-condicion';

const CONTADO: CondicionPagoFilaDto = {
  id: 1,
  nombre: 'Contado',
  cantidadCuotas: 1,
  diasPrimeraCuota: 0,
  diasEntreCuotas: 0,
  activo: true,
};

const GUARDADA: CondicionPagoDetalleDto = {
  ...CONTADO,
  id: 2,
  nombre: '3 cuotas a 30 días',
  cantidadCuotas: 3,
  diasPrimeraCuota: 30,
  diasEntreCuotas: 30,
  fechaUltimaModificacion: '2026-12-08T12:00:00.000Z',
};

async function crear(
  condicion: CondicionPagoFilaDto | null = null,
  respuesta: () => Observable<CondicionPagoDetalleDto> = () => of(GUARDADA),
  extra: { lectura?: boolean; puedeEditar?: boolean } = {},
) {
  const guardar = vi.fn(respuesta);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: { condicion, guardar, ...extra } },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(EditarCondicion);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;

  /** Control del campo con esa etiqueta. */
  const control = (etiqueta: string) => {
    const campo = [...raiz.querySelectorAll('app-campo')].find((c) =>
      c.querySelector('label')?.textContent?.trim().startsWith(etiqueta),
    );
    return campo!.querySelector('input') as HTMLInputElement;
  };
  /** Texto de error visible del campo con esa etiqueta. */
  const error = (etiqueta: string) =>
    control(etiqueta).closest('app-campo')!.querySelector('.campo__error')?.textContent?.trim() ??
    null;
  const escribir = async (etiqueta: string, valor: string) => {
    const input = control(etiqueta);
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { fixture, raiz, guardar, close, control, error, escribir, enviar, texto };
}

describe('Drawer de condición de pago', () => {
  it('con una cuota deja los días entre cuotas en 0 y deshabilitados, y los habilita vacíos al subir las cuotas', async () => {
    const d = await crear();
    expect(d.texto()).toContain('Nueva condición de pago');
    const entre = d.control('Días entre cuotas');
    expect(entre.disabled).toBe(true);
    expect(entre.value).toBe('0');
    expect(d.texto()).toContain('El día de la factura');

    await d.escribir('Cantidad de cuotas', '3');
    expect(entre.disabled).toBe(false);
    expect(entre.value).toBe('');
    expect(d.texto()).toContain('Completar las cuotas y los días para ver los vencimientos.');

    await d.escribir('Cantidad de cuotas', '1');
    expect(entre.disabled).toBe(true);
    expect(entre.value).toBe('0');
  });

  it('con varias cuotas exige los días entre cuotas y muestra la vista previa de los vencimientos', async () => {
    const d = await crear();
    await d.escribir('Nombre', '3 cuotas a 30 días');
    await d.escribir('Cantidad de cuotas', '3');
    await d.escribir('Días hasta la primera cuota', '30');
    await d.enviar();
    expect(d.error('Días entre cuotas')).toBe('Campo obligatorio.');
    expect(d.guardar).not.toHaveBeenCalled();

    await d.escribir('Días entre cuotas', '30');
    expect(d.texto()).toContain('A 30, 60 y 90 días de la factura');
    await d.enviar();
    expect(d.guardar).toHaveBeenCalledWith({
      nombre: '3 cuotas a 30 días',
      cantidadCuotas: 3,
      diasPrimeraCuota: 30,
      diasEntreCuotas: 30,
    });
    expect(d.close).toHaveBeenCalledWith(GUARDADA);
  });

  it('valida los límites de cuotas, días y nombre sin enviar', async () => {
    const d = await crear();
    const casos: [string, string, string][] = [
      ['Cantidad de cuotas', '0', 'El valor mínimo es 1.'],
      ['Cantidad de cuotas', '37', 'El valor máximo es 36.'],
      ['Cantidad de cuotas', '2.5', 'El valor no tiene un formato válido.'],
      ['Días hasta la primera cuota', '-1', 'El valor mínimo es 0.'],
      ['Días hasta la primera cuota', '366', 'El valor máximo es 365.'],
    ];
    for (const [campo, valor, mensaje] of casos) {
      await d.escribir(campo, valor);
      expect(d.error(campo)).toBe(mensaje);
    }

    await d.escribir('Cantidad de cuotas', '2');
    await d.escribir('Días entre cuotas', '0');
    expect(d.error('Días entre cuotas')).toBe('El valor mínimo es 1.');
    await d.escribir('Días entre cuotas', '366');
    expect(d.error('Días entre cuotas')).toBe('El valor máximo es 365.');

    d.fixture.componentInstance['form'].controls.nombre.setValue('x'.repeat(101));
    await d.enviar();
    expect(d.error('Nombre')).toBe('Hasta 100 caracteres.');
    expect(d.guardar).not.toHaveBeenCalled();
  });

  it('muestra en el campo Nombre el nombre duplicado que informa el servidor y queda abierto', async () => {
    const duplicado = new ApiError({
      status: 409,
      code: 'CONDICION_PAGO_NOMBRE_DUPLICADO',
      mensaje: 'Ya existe una condición de pago con ese nombre.',
      campos: { nombre: 'CONDICION_PAGO_NOMBRE_DUPLICADO' },
    });
    const d = await crear(null, () => throwError(() => duplicado));
    await d.escribir('Nombre', 'CONTADO');
    await d.enviar();
    expect(d.error('Nombre')).toBe('Ya existe una condición de pago con ese nombre.');
    expect(d.close).not.toHaveBeenCalled();
  });

  it('muestra en un aviso un error que no corresponde a un campo', async () => {
    const d = await crear(CONTADO, () =>
      throwError(
        () => new ApiError({ status: 500, code: 'ERROR_INTERNO', mensaje: 'Error interno.' }),
      ),
    );
    await d.enviar();
    expect(d.texto()).toContain('La condición no se guardó.');
    expect(d.close).not.toHaveBeenCalled();
  });

  it('en la edición carga la condición, permite desactivarla y advierte que no cambia lo ya registrado', async () => {
    const d = await crear(CONTADO);
    expect(d.texto()).toContain('Editar condición de pago');
    expect(d.texto()).toContain('Los cambios no afectan a las órdenes emitidas');
    expect(d.control('Nombre').value).toBe('Contado');

    (d.raiz.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await d.enviar();
    expect(d.guardar).toHaveBeenCalledWith({
      nombre: 'Contado',
      cantidadCuotas: 1,
      diasPrimeraCuota: 0,
      diasEntreCuotas: 0,
      activo: false,
    });
    expect(d.texto()).toContain('Guardar cambios');
  });

  it('en el alta no ofrece la casilla Activa: la condición se crea activa', async () => {
    const d = await crear();
    expect(d.raiz.querySelector('input[type="checkbox"]')).toBeNull();
    expect(d.texto()).toContain('Crear condición');
  });

  it('desde «Ver» muestra la condición en solo lectura y «Editar» pasa el mismo drawer a la edición', async () => {
    const tresCuotas: CondicionPagoFilaDto = { ...GUARDADA };
    const d = await crear(tresCuotas, undefined, { lectura: true, puedeEditar: true });
    expect(d.raiz.querySelector('form')?.classList).toContain('formulario--lectura');
    expect(d.texto()).toContain('3 cuotas a 30 días');
    const valores = [...d.raiz.querySelectorAll('.input--lectura')].map((v) =>
      v.textContent?.trim(),
    );
    expect(valores).toEqual(['3 cuotas', '30 días', '30 días']);
    expect(
      (d.raiz.querySelector('input[formControlName="nombre"]') as HTMLInputElement).disabled,
    ).toBe(true);
    expect(d.texto()).not.toContain('Guardar cambios');

    const botones = () =>
      [...d.raiz.querySelectorAll('button')].map((b) => b.textContent?.trim()).filter(Boolean);
    expect(botones()).toEqual(expect.arrayContaining(['Cerrar', 'Editar']));

    [...d.raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Editar')!.click();
    await d.fixture.whenStable();
    expect(d.raiz.querySelector('form')?.classList).not.toContain('formulario--lectura');
    expect(d.control('Días entre cuotas').disabled).toBe(false);
    expect(d.texto()).toContain('Guardar cambios');
  });

  it('desde «Ver» sin permiso de edición solo ofrece «Cerrar»', async () => {
    const d = await crear(CONTADO, undefined, { lectura: true, puedeEditar: false });
    const botones = [...d.raiz.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(botones).not.toContain('Editar');
    expect(botones).toContain('Cerrar');
    await d.enviar();
    expect(d.guardar).not.toHaveBeenCalled();
  });
});
