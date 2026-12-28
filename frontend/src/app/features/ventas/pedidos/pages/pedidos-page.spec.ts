import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { PedidoFilaDto } from '../data-access/models/pedidos.dto';
import PedidosPage from './pedidos-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function fila(cambios: Partial<PedidoFilaDto> = {}): PedidoFilaDto {
  return {
    id: 3,
    ventaId: 13,
    venta: 'V-00013',
    canal: 'REDES_SOCIALES',
    fechaVenta: '2026-12-12T15:00:00.000Z',
    nombreDestinatario: 'Carolina Paz',
    localidad: 'Ciudad Autónoma de Buenos Aires',
    provincia: 'CIUDAD_AUTONOMA_DE_BUENOS_AIRES',
    estado: 'PREPARADO',
    fechaEntregaEstimada: '2026-12-11',
    demorado: true,
    operadorLogistico: null,
    bultos: 1,
    unidades: 2,
    ...cambios,
  };
}

async function crear(url = '/ventas/pedidos') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ventas/pedidos', component: PedidosPage },
        { path: 'ventas/pedidos/:id', component: Vacio },
        { path: 'ventas/:id', component: Vacio },
        { path: 'login', component: Vacio },
      ]),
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
  return { backend, raiz, texto, router: TestBed.inject(Router) };
}

describe('PedidosPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista los pedidos por fecha de entrega estimada y marca los demorados', async () => {
    const { backend, texto } = await crear();
    const solicitud = backend.expectOne((r) => r.url === 'pedidos');
    expect(solicitud.request.params.get('orden')).toBe('fechaEntregaEstimada');
    expect(solicitud.request.params.get('direccion')).toBe('asc');
    solicitud.flush({ datos: [fila()], total: 1, pagina: 1, tamanio: 25 });
    await esperar();

    expect(texto()).toContain('V-00013');
    expect(texto()).toContain('Carolina Paz');
    // La localidad que nombra a la provincia no la repite
    expect(texto()).not.toContain('Buenos Aires, Ciudad Autónoma');
    expect(texto()).toContain('Demorado');
    expect(texto()).toContain('Preparado');
  });

  it('filtra por estado y conserva el filtro en la dirección', async () => {
    const { backend, raiz, router } = await crear();
    backend
      .expectOne((r) => r.url === 'pedidos')
      .flush({ datos: [], total: 0, pagina: 1, tamanio: 25 });
    await esperar();

    const estado = raiz.querySelectorAll('select')[0] as HTMLSelectElement;
    estado.selectedIndex = [...estado.options].findIndex((o) => o.text === 'Despachado');
    estado.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar();

    expect(router.url).toContain('estado=DESPACHADO');
    const filtrada = backend.expectOne((r) => r.url === 'pedidos');
    expect(filtrada.request.params.get('estado')).toBe('DESPACHADO');
    filtrada.flush({ datos: [fila({ estado: 'DESPACHADO' })], total: 1, pagina: 1, tamanio: 25 });
  });

  it('muestra el error de la carga con la opción de reintentar', async () => {
    const { backend, texto } = await crear();
    backend
      .expectOne((r) => r.url === 'pedidos')
      .flush(
        { status: 500, code: 'ERROR_INTERNO', mensaje: 'Error.' },
        { status: 500, statusText: 'Error' },
      );
    await esperar();
    expect(texto()).toContain('Reintentar');
  });
});
