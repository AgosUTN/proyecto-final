import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ToastService } from '@shared/ui';
import { VentaParaDevolverDto } from '../data-access/models/devoluciones.dto';
import SolicitudDevolucionPage from './solicitud-devolucion-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function venta(cambios: Partial<VentaParaDevolverDto> = {}): VentaParaDevolverDto {
  const linea = {
    varianteId: 1,
    producto: 'Copa de vino Bordeaux',
    codigoSku: 'CRI-101-TRA-VID-450',
    color: 'Transparente',
    material: null,
    tamanio: '450 ml',
  };
  return {
    id: 412,
    numero: 'V-00412',
    fechaVenta: '2026-12-01T15:00:00.000Z',
    canal: 'MOSTRADOR',
    cliente: null,
    totalNeto: 40050,
    estado: 'ENTREGADA',
    entrega: '2026-12-01',
    diasDesdeEntrega: 4,
    diasSinMotivo: 10,
    metodoInicial: 'DINERO_EFECTIVO',
    lineas: [
      {
        lineaVentaId: 31,
        ...linea,
        cantidad: 4,
        subtotal: 35600,
        solicitada: 1,
        devueltasPorNota: 0,
        devolvible: 3,
      },
      {
        lineaVentaId: 32,
        ...linea,
        varianteId: 2,
        producto: 'Fuente ovalada de porcelana',
        codigoSku: 'POR-210-BLA',
        color: 'Blanco',
        tamanio: null,
        cantidad: 1,
        subtotal: 4450,
        solicitada: 0,
        devueltasPorNota: 0,
        devolvible: 1,
      },
    ],
    ...cambios,
  };
}

async function crear(url = '/ventas/devoluciones/nueva?venta=412') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/devoluciones/nueva', component: SolicitudDevolucionPage },
          { path: 'ventas/devoluciones/:id', component: Vacio },
          { path: 'ventas/devoluciones', component: Vacio },
          { path: 'login', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === nombre) as
      HTMLButtonElement | undefined;
  const cantidades = () => [...raiz.querySelectorAll('tbody input')] as HTMLInputElement[];
  const motivos = () => [...raiz.querySelectorAll('tbody select')] as HTMLSelectElement[];
  const escribir = async (input: HTMLInputElement, valor: string) => {
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    await esperar();
  };
  const elegir = async (select: HTMLSelectElement, valor: string) => {
    select.value = valor;
    select.dispatchEvent(new Event('change'));
    await esperar();
  };
  return {
    backend,
    raiz,
    texto,
    boton,
    cantidades,
    motivos,
    escribir,
    elegir,
    router: TestBed.inject(Router),
  };
}

describe('SolicitudDevolucionPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('sin venta en la dirección, invita a elegirla y no consulta ninguna', async () => {
    const { texto, boton } = await crear('/ventas/devoluciones/nueva');
    expect(texto()).toContain('Sin venta seleccionada');
    expect(boton('Registrar solicitud')).toBeUndefined();
  });

  it('muestra las líneas de la venta con lo ya solicitado y el plazo de la política', async () => {
    const { backend, texto } = await crear();
    backend.expectOne('devoluciones/ventas/412').flush({ datos: venta() });
    await esperar();
    expect(texto()).toContain('Venta V-00412 por Mostrador, entregada el 01/12/2026.');
    expect(texto()).toContain('Transcurrieron 4 días desde la entrega.');
    expect(texto()).toContain('Copa de vino Bordeaux · Transparente · 450 ml');
  });

  it('RNS-DEV-03: valida la cantidad contra lo que queda por devolver y exige el motivo', async () => {
    const { backend, texto, boton, cantidades, escribir } = await crear();
    backend.expectOne('devoluciones/ventas/412').flush({ datos: venta() });
    await esperar();

    await escribir(cantidades()[0]!, '4');
    expect(texto()).toContain('Se admiten hasta 3 unidades.');
    await escribir(cantidades()[0]!, '2');
    boton('Registrar solicitud')!.click();
    await esperar();
    expect(texto()).toContain('Seleccionar el motivo.');
  });

  it('RNS-DEV-07: fuera del plazo, solo se ofrecen los motivos imputables al negocio', async () => {
    const { backend, texto, motivos } = await crear();
    backend.expectOne('devoluciones/ventas/412').flush({ datos: venta({ diasDesdeEntrega: 12 }) });
    await esperar();
    expect(texto()).toContain('Plazo de la política vencido.');
    const opciones = [...motivos()[0]!.options];
    const habilitada = (texto: string) => !opciones.find((o) => o.text.trim() === texto)!.disabled;
    expect(habilitada('Defecto de fabricación')).toBe(true);
    expect(habilitada('Cambio de opinión')).toBe(false);
  });

  it('registra una devolución por línea elegida y abre su detalle', async () => {
    const { backend, boton, cantidades, motivos, escribir, elegir, router } = await crear();
    backend.expectOne('devoluciones/ventas/412').flush({ datos: venta() });
    await esperar();
    const exito = vi.spyOn(TestBed.inject(ToastService), 'exito');

    await escribir(cantidades()[0]!, '2');
    await elegir(motivos()[0]!, 'PRODUCTO_EQUIVOCADO');
    boton('Registrar solicitud')!.click();
    await esperar();

    const solicitud = backend.expectOne('devoluciones');
    expect(solicitud.request.body).toEqual({
      ventaId: 412,
      lineas: [{ lineaVentaId: 31, cantidad: 2, motivo: 'PRODUCTO_EQUIVOCADO' }],
    });
    solicitud.flush({ datos: [{ id: 12, numero: 'D-00012' }] });
    await esperar();
    expect(exito).toHaveBeenCalledWith('Devolución D-00012 solicitada.');
    expect(router.url).toBe('/ventas/devoluciones/12');
  });

  it('sin unidades indicadas, lo informa sin enviar la solicitud', async () => {
    const { backend, texto, boton } = await crear();
    backend.expectOne('devoluciones/ventas/412').flush({ datos: venta() });
    await esperar();
    boton('Registrar solicitud')!.click();
    await esperar();
    expect(texto()).toContain('Indicar la cantidad a devolver de al menos una línea.');
  });
});
