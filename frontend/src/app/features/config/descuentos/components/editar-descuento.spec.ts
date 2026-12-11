import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '@core/http/api-error';
import { DescuentoAltaDto, DescuentoDetalleDto } from '../data-access/models/descuento.dto';
import { EditarDescuento } from './editar-descuento';

const DETALLE: DescuentoDetalleDto = {
  id: 1,
  nombre: 'Semana de la cristalería',
  tipoDescuento: 'PORCENTAJE',
  valor: 15,
  aplicableA: 'CATEGORIA',
  alcance: 'Cristalería',
  cantidadMinimaCompra: 1,
  fechaInicio: '2026-12-01',
  fechaFin: '2026-12-31',
  fechaCancelacion: null,
  estado: 'VIGENTE',
  categoria: { id: 4, nombre: 'Cristalería' },
  producto: null,
  variante: null,
  fechaUltimaModificacion: '2026-12-10T12:00:00.000Z',
};

async function crear(
  descuento: DescuentoDetalleDto | null = null,
  respuesta: () => Observable<DescuentoDetalleDto> = () => of(DETALLE),
  lectura = false,
) {
  const guardar = vi.fn((_dto: DescuentoAltaDto) => respuesta());
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DIALOG_DATA, useValue: { descuento, guardar, lectura } },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(EditarDescuento);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;

  const campo = (etiqueta: string) =>
    [...raiz.querySelectorAll('app-campo')].find((c) =>
      c.querySelector('label')?.textContent?.trim().startsWith(etiqueta),
    ) as HTMLElement | undefined;
  const control = (etiqueta: string) =>
    campo(etiqueta)!.querySelector('input, select') as HTMLInputElement | HTMLSelectElement;
  const error = (etiqueta: string) =>
    campo(etiqueta)?.querySelector('.campo__error')?.textContent?.trim() ?? null;
  const escribir = async (etiqueta: string, valor: string) => {
    const c = control(etiqueta);
    c.value = valor;
    c.dispatchEvent(new Event(c instanceof HTMLSelectElement ? 'change' : 'input'));
    c.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { fixture, raiz, guardar, close, campo, control, error, escribir, enviar, texto };
}

describe('Drawer de descuento', () => {
  it('con alcance «Toda la tienda» no pide un registro y envía las relaciones en nulo', async () => {
    const d = await crear();
    expect(d.texto()).toContain('Nuevo descuento');
    expect(d.campo('Categoría')).toBeUndefined();

    await d.escribir('Nombre', 'Fin de año');
    await d.escribir('Porcentaje', '10');
    await d.escribir('Hasta', '2099-12-31');
    await d.enviar();

    expect(d.guardar).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: 'Fin de año',
        aplicableA: 'TODA_TIENDA',
        tipoDescuento: 'PORCENTAJE',
        valor: 10,
        cantidadMinimaCompra: 1,
        categoriaId: null,
        productoId: null,
        varianteId: null,
      }),
    );
    expect(d.close).toHaveBeenCalledWith(DETALLE);
  });

  it('con alcance por categoría exige elegirla', async () => {
    const d = await crear();
    await d.escribir('Alcance', 'CATEGORIA');
    expect(d.campo('Categoría')).toBeDefined();
    await d.escribir('Nombre', 'Cristalería');
    await d.escribir('Porcentaje', '10');
    await d.enviar();
    expect(d.guardar).not.toHaveBeenCalled();
    expect(d.error('Categoría')).not.toBeNull();
  });

  it('un porcentaje no supera 100 y la fecha de fin no es anterior a la de inicio', async () => {
    const d = await crear();
    await d.escribir('Porcentaje', '120');
    await d.escribir('Desde', '2026-12-20');
    await d.escribir('Hasta', '2026-12-10');
    await d.enviar();
    expect(d.guardar).not.toHaveBeenCalled();
    expect(d.error('Porcentaje')).not.toBeNull();
    expect(d.error('Hasta')).toBe('La fecha de fin no puede ser anterior a la de inicio.');
  });

  it('ubica en el selector del alcance el error que la API informa en el producto', async () => {
    const error = new ApiError({
      status: 409,
      code: 'DESCUENTO_SERVICIO',
      mensaje: 'Servicio.',
      campos: { categoriaId: 'DESCUENTO_SERVICIO' },
    });
    const d = await crear(DETALLE, () => throwError(() => error));
    await d.enviar();
    expect(d.guardar).toHaveBeenCalled();
    expect(d.error('Categoría')).toBe(
      'Un producto de tipo servicio no se vende y no admite descuentos.',
    );
    expect(d.close).not.toHaveBeenCalled();
  });

  it('en solo lectura muestra «Cerrar» y «Editar», que habilita el formulario', async () => {
    const d = await crear(DETALLE, undefined, true);
    expect(d.texto()).toContain('Semana de la cristalería');
    expect(d.texto()).toContain('Vigente');
    expect((d.control('Nombre') as HTMLInputElement).disabled).toBe(true);
    const editar = [...d.raiz.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Editar',
    )!;
    editar.click();
    await d.fixture.whenStable();
    expect((d.control('Nombre') as HTMLInputElement).disabled).toBe(false);
    expect(d.texto()).toContain('Editar descuento');
  });
});
