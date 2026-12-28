import { Component } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DatosFiscalesDetalleDto } from '../data-access/models/datos-fiscales.dto';
import DatosFiscalesPage from './datos-fiscales-page';

@Component({ template: '' })
class Vacio {}

const esperar = () => new Promise((r) => setTimeout(r, 0));

const INICIALES: DatosFiscalesDetalleDto = {
  cuit: null,
  razonSocial: null,
  domicilioComercial: null,
  ingresosBrutos: null,
  inicioActividades: null,
  condicionIva: 'RESPONSABLE_INSCRIPTO',
  puntoVenta: 1,
  alicuotaIvaGeneral: 21,
  preciosIncluyenIva: true,
  montoMaximoTicket: null,
  montoIdentificacionConsumidorFinal: 10000000,
  completos: false,
  fechaUltimaModificacion: '2026-12-07T03:00:00.000Z',
};

const COMPLETOS: DatosFiscalesDetalleDto = {
  ...INICIALES,
  cuit: '30712345671',
  razonSocial: 'Bazar Champagne Florentina S.R.L.',
  domicilioComercial: 'San Martín 1250, Paraná, Entre Ríos',
  ingresosBrutos: '901-123456-7',
  inicioActividades: '1996-03-01',
  completos: true,
};

/** Abre la pestaña y responde la carga con los datos indicados. */
async function crear(datos: DatosFiscalesDetalleDto) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'config/parametros', component: Vacio },
        { path: 'config/parametros/datos-fiscales', component: DatosFiscalesPage },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/config/parametros/datos-fiscales');
  await esperar();
  backend.expectOne('datos-fiscales').flush({ datos });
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

describe('Datos fiscales', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('avisa en la bajada que faltan el CUIT y la razón social', async () => {
    const f = await crear(INICIALES);
    expect(f.texto()).toContain('El CUIT y la razón social del negocio están pendientes.');
    expect(f.control('alicuotaIvaGeneral').value).toBe('21');
    expect(f.control('preciosIncluyenIva').checked).toBe(true);
    expect(f.control('montoMaximoTicket').value).toBe('');
    expect(f.control('montoIdentificacionConsumidorFinal').value).toBe('10.000.000');
  });

  it('resume los datos cargados en la bajada, con el CUIT con guiones', async () => {
    const f = await crear(COMPLETOS);
    expect(f.texto()).toContain(
      'Bazar Champagne Florentina S.R.L. · CUIT 30-71234567-1 · Responsable inscripto. Los precios de venta incluyen el IVA.',
    );
    expect(f.control('cuit').value).toBe('30-71234567-1');
  });

  it('no envía el formulario sin el CUIT ni la razón social', async () => {
    const f = await crear(INICIALES);
    await f.enviar();
    expect(f.texto()).toContain('2 campos requieren corrección en Datos fiscales.');
    f.backend.expectNone((r) => r.method === 'PUT');
  });

  it('informa un dígito verificador incorrecto del CUIT', async () => {
    const f = await crear(INICIALES);
    f.escribir('cuit', '30-71234567-9');
    f.control('cuit').dispatchEvent(new Event('blur'));
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('El dígito verificador del CUIT no es válido.');
  });

  it('envía el formulario completo, sin importe máximo del ticket si quedó vacío', async () => {
    const f = await crear(INICIALES);
    f.escribir('razonSocial', ' Bazar Champagne Florentina S.R.L. ');
    f.escribir('cuit', '30-71234567-1');
    f.escribir('puntoVenta', '3');
    f.control('preciosIncluyenIva').click();
    f.escribir('domicilioComercial', ' San Martín 1250, Paraná ');
    f.escribir('inicioActividades', '1996-03-01');
    await f.enviar();
    await esperar();

    const pedido = f.backend.expectOne((r) => r.method === 'PUT' && r.url === 'datos-fiscales');
    expect(pedido.request.body).toEqual({
      razonSocial: 'Bazar Champagne Florentina S.R.L.',
      cuit: '30-71234567-1',
      domicilioComercial: 'San Martín 1250, Paraná',
      ingresosBrutos: null,
      inicioActividades: '1996-03-01',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
      puntoVenta: 3,
      alicuotaIvaGeneral: 21,
      preciosIncluyenIva: false,
      montoMaximoTicket: null,
      montoIdentificacionConsumidorFinal: 10000000,
    });
    pedido.flush({ datos: { ...COMPLETOS, puntoVenta: 3, preciosIncluyenIva: false } });
    await esperar();
    f.backend
      .expectOne('datos-fiscales')
      .flush({ datos: { ...COMPLETOS, puntoVenta: 3, preciosIncluyenIva: false } });
    await esperar();
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('El IVA se suma a los precios de venta.');
  });

  it('advierte los datos que faltan en las facturas, sin impedir guardar', async () => {
    const f = await crear({ ...COMPLETOS, ingresosBrutos: null });
    expect(f.texto()).toContain('Datos obligatorios en las facturas.');
    expect(f.control('domicilioComercial').value).toBe('San Martín 1250, Paraná, Entre Ríos');
  });

  it('muestra debajo del campo el error que informa el servidor', async () => {
    const f = await crear(COMPLETOS);
    await f.enviar();
    await esperar();
    f.backend
      .expectOne((r) => r.method === 'PUT')
      .flush(
        { status: 400, code: 'VALIDACION', mensaje: 'x', campos: { puntoVenta: 'FUERA_DE_RANGO' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await esperar();
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('El valor está fuera del rango permitido.');
  });
});
