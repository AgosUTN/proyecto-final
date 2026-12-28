import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DevolucionFilaDto } from '../data-access/models/devoluciones.dto';
import DevolucionesPage from './devoluciones-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function fila(cambios: Partial<DevolucionFilaDto> = {}): DevolucionFilaDto {
  return {
    id: 12,
    numero: 'D-00012',
    ventaId: 412,
    venta: 'V-00412',
    varianteId: 1,
    producto: 'Copa de vino Bordeaux',
    codigoSku: 'CRI-101-TRA-VID-450',
    color: 'Transparente',
    material: null,
    tamanio: '450 ml',
    cantidadDevuelta: 2,
    motivo: 'DEFECTO_FABRICACION',
    estado: 'PENDIENTE_APROBACION',
    fechaDevolucion: '2026-12-13T15:00:00.000Z',
    importeReembolso: 17800,
    importeEnvioReembolsado: 1500,
    ...cambios,
  };
}

async function crear(
  url = '/ventas/devoluciones',
  permisos: Permiso[] = ['devoluciones:registrar'],
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ventas/devoluciones', component: DevolucionesPage },
        { path: 'ventas/devoluciones/:id', component: Vacio },
        { path: 'login', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      {
        provide: AuthStore,
        useValue: { puede: (p: Permiso) => permisos.includes(p), limpiar: () => undefined },
      },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { backend, raiz, texto, router: TestBed.inject(Router) };
}

describe('DevolucionesPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista las devoluciones de la más reciente a la más antigua, con el importe y el envío', async () => {
    const { backend, texto, raiz } = await crear();
    const solicitud = backend.expectOne((r) => r.url === 'devoluciones');
    expect(solicitud.request.params.get('orden')).toBe('fechaDevolucion');
    expect(solicitud.request.params.get('direccion')).toBe('desc');
    solicitud.flush({ datos: [fila()], total: 1, pagina: 1, tamanio: 25 });
    await esperar();

    expect(texto()).toContain('D-00012');
    expect(texto()).toContain('V-00412');
    expect(texto()).toContain('Copa de vino Bordeaux · Transparente · 450 ml');
    expect(texto()).toContain('Defecto de fabricación');
    expect(texto()).toContain('$19.300');
    expect(texto()).toContain('Pendiente de aprobación');
    expect(raiz.querySelector('a[href="/ventas/devoluciones/nueva"]')).not.toBeNull();
  });

  it('filtra por motivo y conserva el filtro en la dirección', async () => {
    const { backend, raiz, router } = await crear();
    backend
      .expectOne((r) => r.url === 'devoluciones')
      .flush({ datos: [], total: 0, pagina: 1, tamanio: 25 });
    await esperar();

    const motivo = raiz.querySelectorAll('select')[1] as HTMLSelectElement;
    motivo.selectedIndex = [...motivo.options].findIndex((o) => o.text === 'Cambio de opinión');
    motivo.dispatchEvent(new Event('change'));
    await esperar();

    expect(router.url).toContain('motivo=CAMBIO_OPINION');
    const filtrada = backend.expectOne((r) => r.url === 'devoluciones');
    expect(filtrada.request.params.get('motivo')).toBe('CAMBIO_OPINION');
    filtrada.flush({ datos: [], total: 0, pagina: 1, tamanio: 25 });
    await esperar();
    expect(raiz.textContent).toContain('Ninguna devolución coincide con los filtros');
  });

  it('las devoluciones de una venta se filtran desde su detalle y se quitan con «Ver todas las ventas»', async () => {
    const { backend, raiz, router } = await crear('/ventas/devoluciones?ventaId=412');
    const solicitud = backend.expectOne((r) => r.url === 'devoluciones');
    expect(solicitud.request.params.get('ventaId')).toBe('412');
    solicitud.flush({ datos: [fila()], total: 1, pagina: 1, tamanio: 25 });
    await esperar();

    const quitar = [...raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Ver todas las ventas'),
    ) as HTMLButtonElement;
    quitar.click();
    await esperar();
    expect(router.url).not.toContain('ventaId');
    backend
      .expectOne((r) => r.url === 'devoluciones')
      .flush({ datos: [], total: 0, pagina: 1, tamanio: 25 });
  });

  it('sin el permiso de registrar, no ofrece solicitar una devolución', async () => {
    const { backend, raiz } = await crear('/ventas/devoluciones', ['devoluciones:verificar']);
    backend
      .expectOne((r) => r.url === 'devoluciones')
      .flush({ datos: [fila()], total: 1, pagina: 1, tamanio: 25 });
    await esperar();
    expect(raiz.querySelector('a[href="/ventas/devoluciones/nueva"]')).toBeNull();
  });
});
