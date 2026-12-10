import { Component } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ToleranciasCompraDetalleDto } from '../data-access/models/tolerancias-compra.dto';
import ToleranciasPage from './tolerancias-page';

@Component({ template: '' })
class Vacio {}

const esperar = () => new Promise((r) => setTimeout(r, 0));

const INICIALES: ToleranciasCompraDetalleDto = {
  toleranciaPrecioPorcentaje: 0,
  toleranciaCantidadPorcentaje: 0,
  toleranciaTotalPorcentaje: 0,
  fechaUltimaModificacion: '2026-12-09T03:00:00.000Z',
};

/** Abre la pestaña y responde la carga con las tolerancias indicadas. */
async function crear(datos: ToleranciasCompraDetalleDto = INICIALES) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'config/parametros', component: Vacio },
        { path: 'config/parametros/tolerancias-de-compra', component: ToleranciasPage },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/config/parametros/tolerancias-de-compra');
  await esperar();
  backend.expectOne('tolerancias-compra').flush({ datos });
  await esperar();
  await harness.fixture.whenStable();
  const raiz = harness.routeNativeElement as HTMLElement;

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const control = (nombre: string) =>
    raiz.querySelector(`[formControlName="${nombre}"]`) as HTMLInputElement;
  const escribir = (nombre: string, valor: string) => {
    const campo = control(nombre);
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  };
  return { harness, backend, raiz, texto, control, escribir, enviar };
}

describe('Tolerancias de compra', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra la pestaña con los tres porcentajes y la ayuda de cada uno', async () => {
    const f = await crear();
    const pestana = f.raiz.querySelector('[role="tab"][aria-selected="true"]');
    expect(pestana?.textContent).toContain('Tolerancias de compra');
    expect(f.texto()).toContain(
      'Las tolerancias están en 0 %. Todo exceso sobre la orden de compra requiere aprobación.',
    );
    expect(f.control('toleranciaPrecioPorcentaje').value).toBe('0');
    expect(f.texto()).toContain(
      'Se controla en el primer documento que llega, sea remito o factura.',
    );
    expect(f.texto()).toContain('Exceso del precio facturado sobre el de la orden.');
    expect(f.texto()).toContain('Exceso del importe neto de la factura');
    expect(f.texto()).toContain('Solo cuenta el exceso');
  });

  it('resume en la bajada los porcentajes vigentes', async () => {
    const f = await crear({
      ...INICIALES,
      toleranciaPrecioPorcentaje: 2,
      toleranciaCantidadPorcentaje: 5,
      toleranciaTotalPorcentaje: 1.25,
    });
    expect(f.texto()).toContain(
      'Se admite un exceso del 2 % en el precio, del 5 % en la cantidad y del 1,25 % en el total sobre la orden de compra.',
    );
  });

  it('valida el rango y los decimales sin enviar el formulario', async () => {
    const f = await crear();
    f.escribir('toleranciaPrecioPorcentaje', '120');
    f.escribir('toleranciaTotalPorcentaje', '1.255');
    f.escribir('toleranciaCantidadPorcentaje', '');
    await f.enviar();

    expect(f.backend.match((r) => r.method === 'PUT')).toHaveLength(0);
    expect(f.texto()).toContain('El valor máximo es 100.');
    expect(f.texto()).toContain('Hasta dos decimales.');
    expect(f.texto()).toContain('Campo obligatorio.');
    expect(f.texto()).toContain('3 campos requieren corrección en Tolerancias de compra.');
  });

  it('guarda los tres porcentajes y vuelve a cargar los vigentes', async () => {
    const f = await crear();
    f.escribir('toleranciaPrecioPorcentaje', '2.5');
    f.escribir('toleranciaCantidadPorcentaje', '5');
    f.escribir('toleranciaTotalPorcentaje', '1');
    await f.enviar();

    const pedido = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'tolerancias-compra');
    expect(pedido.request.body).toEqual({
      toleranciaPrecioPorcentaje: 2.5,
      toleranciaCantidadPorcentaje: 5,
      toleranciaTotalPorcentaje: 1,
    });
    const guardadas = {
      ...INICIALES,
      toleranciaPrecioPorcentaje: 2.5,
      toleranciaCantidadPorcentaje: 5,
      toleranciaTotalPorcentaje: 1,
    };
    pedido.flush({ datos: guardadas });
    await esperar();
    f.backend.expectOne('tolerancias-compra').flush({ datos: guardadas });
    await esperar();
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('del 2,5 % en el precio');
  });

  it('muestra debajo del campo el error que informa el servidor', async () => {
    const f = await crear();
    f.escribir('toleranciaPrecioPorcentaje', '3');
    await f.enviar();
    f.backend
      .expectOne((r) => r.method === 'PUT')
      .flush(
        {
          status: 400,
          code: 'VALIDACION',
          mensaje: 'Datos inválidos.',
          campos: { toleranciaPrecioPorcentaje: 'FUERA_DE_RANGO' },
        },
        { status: 400, statusText: 'Bad Request' },
      );
    await esperar();
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('El valor está fuera del rango permitido.');
  });
});
