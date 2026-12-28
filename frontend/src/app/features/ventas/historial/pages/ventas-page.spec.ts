import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { VendedorDto, VentaFilaDto } from '../data-access/models/ventas.dto';
import VentasPage from './ventas-page';

@Component({ template: '' })
class Vacio {}

/**
 * Deja correr la navegación, los efectos y la detección de cambios sin esperar las solicitudes pendientes. El segundo
 * turno da lugar a la detección de cambios que se programa cuando un recurso recibe su respuesta.
 */
const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function fila(cambios: Partial<VentaFilaDto> = {}): VentaFilaDto {
  return {
    id: 412,
    numero: 'V-00412',
    fecha: '2026-11-14T14:42:00.000Z',
    estado: 'ENTREGADA',
    estadoFacturacion: 'SIN_FACTURAR',
    canal: 'MOSTRADOR',
    medioPago: 'EFECTIVO',
    totalNeto: 18500.5,
    unidades: 3,
    vendedor: 'lgomez',
    cliente: null,
    motivoRechazoFactura: null,
    ...cambios,
  };
}

const FILAS: VentaFilaDto[] = [
  fila(),
  fila({
    id: 411,
    numero: 'V-00411',
    estado: 'PENDIENTE',
    estadoFacturacion: 'PENDIENTE_FACTURACION',
    medioPago: 'DEBITO',
    cliente: 'Ferretería Del Paraná SRL',
  }),
];

const VENDEDORES: VendedorDto[] = [
  { id: 4, nombreUsuario: 'lgomez' },
  { id: 9, nombreUsuario: 'mrios' },
];

async function crear(url = '/ventas', vendedores: VendedorDto[] | null = VENDEDORES) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ventas', component: VentasPage },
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

  const solicitudVendedores = backend.expectOne((r) => r.url === 'ventas/vendedores');
  if (vendedores) {
    solicitudVendedores.flush({
      datos: vendedores,
      total: vendedores.length,
      pagina: 1,
      tamanio: 100,
    });
  } else {
    solicitudVendedores.flush(
      { status: 500, code: 'ERROR_INTERNO', mensaje: 'Error interno.' },
      { status: 500, statusText: 'Error' },
    );
  }
  await esperar();

  const listados = () => backend.match((r) => r.url === 'ventas');
  const responder = async (datos = FILAS) => {
    const solicitudes = listados();
    for (const req of solicitudes) {
      req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    }
    await esperar();
    return solicitudes;
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const filas = () => [...raiz.querySelectorAll('tbody tr')] as HTMLElement[];
  const cambiar = async (selector: string, valor: string, evento = 'change') => {
    const campo = raiz.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    campo.value = valor;
    campo.dispatchEvent(new Event(evento));
    await esperar();
  };

  return { backend, raiz, responder, listados, texto, filas, cambiar };
}

describe('VentasPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista las ventas de la más reciente a la más antigua, con su estado y su facturación', async () => {
    const { responder, texto, filas, raiz } = await crear();
    const [solicitud] = await responder();

    expect(solicitud.request.params.get('orden')).toBe('fecha');
    expect(solicitud.request.params.get('direccion')).toBe('desc');
    expect(filas()).toHaveLength(2);
    expect(filas()[0].textContent).toContain('V-00412');
    expect(filas()[0].textContent).toContain('14/11/2026 11:42');
    expect(filas()[0].textContent).toContain('Consumidor final');
    expect(filas()[0].textContent).toContain('Mostrador');
    expect(filas()[0].textContent).toContain('Efectivo');
    expect(filas()[0].textContent).toContain('$18.500,50');
    expect(filas()[0].textContent).toContain('Entregada');
    expect(filas()[0].textContent).toContain('Sin facturar');
    expect(filas()[1].textContent).toContain('Ferretería Del Paraná SRL');
    expect(filas()[1].textContent).toContain('Pendiente de cobro');
    expect(filas()[1].textContent).toContain('Pendiente de facturación');
    expect(texto()).toContain('2 ventas registradas en todos los canales');
    expect(raiz.querySelector('tbody a')?.getAttribute('href')).toBe('/ventas/412');
  });

  it('envía los filtros de la URL y convierte las fechas a instantes de Argentina', async () => {
    const { responder } = await crear(
      '/ventas?estado=PENDIENTE&canal=MOSTRADOR&desde=2026-11-01&hasta=2026-11-30',
    );
    const [solicitud] = await responder([]);

    const params = solicitud.request.params;
    expect(params.get('estado')).toBe('PENDIENTE');
    expect(params.get('canal')).toBe('MOSTRADOR');
    expect(params.get('desde')).toBe('2026-11-01T00:00:00-03:00');
    // El último día del rango queda incluido: el límite es el inicio del día siguiente
    expect(params.get('hasta')).toBe('2026-12-01T00:00:00-03:00');
  });

  it('filtra por estado de facturación y por medio de pago desde los selectores', async () => {
    const { responder, cambiar } = await crear();
    await responder();

    await cambiar('#filtro-facturacion', 'PENDIENTE_FACTURACION');
    const [porFacturacion] = await responder([FILAS[1]]);
    expect(porFacturacion.request.params.get('estadoFacturacion')).toBe('PENDIENTE_FACTURACION');
    expect(TestBed.inject(Router).url).toContain('estadoFacturacion=PENDIENTE_FACTURACION');

    await cambiar('#filtro-medio', 'DEBITO');
    const [porMedio] = await responder([FILAS[1]]);
    expect(porMedio.request.params.get('medioPago')).toBe('DEBITO');
    expect(porMedio.request.params.get('estadoFacturacion')).toBe('PENDIENTE_FACTURACION');
  });

  it('filtra por vendedor con los usuarios que registraron ventas', async () => {
    const { responder, cambiar, raiz } = await crear();
    await responder();

    const opciones = [...raiz.querySelectorAll('#filtro-vendedor option')].map((o) =>
      o.textContent?.trim(),
    );
    expect(opciones).toEqual(['Todos los vendedores', 'lgomez', 'mrios']);

    await cambiar('#filtro-vendedor', '9');
    const [solicitud] = await responder([FILAS[1]]);
    expect(solicitud.request.params.get('vendedorId')).toBe('9');
    expect(TestBed.inject(Router).url).toContain('vendedorId=9');
  });

  it('conserva el vendedor de la URL y lo quita con los demás filtros', async () => {
    const { responder, raiz } = await crear('/ventas?vendedorId=4');
    const [solicitud] = await responder([]);

    expect(solicitud.request.params.get('vendedorId')).toBe('4');
    expect((raiz.querySelector('#filtro-vendedor') as HTMLSelectElement).value).toBe('4');
    const quitar = [...raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Quitar filtros'),
    )!;
    quitar.click();
    await esperar();
    const [sinFiltros] = await responder();
    expect(sinFiltros.request.params.has('vendedorId')).toBe(false);
  });

  it('lista las ventas aunque la lista de vendedores no esté disponible', async () => {
    const { responder, filas, raiz } = await crear('/ventas', null);
    await responder();

    expect(filas()).toHaveLength(2);
    expect(raiz.querySelectorAll('#filtro-vendedor option')).toHaveLength(1);
  });

  it('busca por número de venta, comprador o CUIT después de una pausa', async () => {
    const { responder, cambiar, listados } = await crear();
    await responder();

    await cambiar('#buscar-venta', 'paraná', 'input');
    expect(listados()).toHaveLength(0);
    await esperar(350);
    const [solicitud] = await responder([FILAS[1]]);
    expect(solicitud.request.params.get('q')).toBe('paraná');
  });

  it('no consulta con un rango de fechas inválido y lo informa', async () => {
    const { listados, texto } = await crear('/ventas?desde=2026-11-30&hasta=2026-11-01');

    expect(listados()).toHaveLength(0);
    expect(texto()).toContain('Rango de fechas inválido.');
  });

  it('ofrece quitar los filtros cuando ninguna venta coincide', async () => {
    const { responder, texto, raiz } = await crear('/ventas?estado=CANCELADA');
    await responder([]);

    expect(texto()).toContain('Ninguna venta coincide con los filtros');
    const quitar = [...raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Quitar filtros'),
    )!;
    quitar.click();
    await esperar();
    const [solicitud] = await responder();
    expect(solicitud.request.params.has('estado')).toBe(false);
  });

  it('informa el error de carga y permite reintentar', async () => {
    const { backend, texto, raiz, responder, filas } = await crear();
    backend
      .expectOne((r) => r.url === 'ventas')
      .flush(
        { status: 500, code: 'ERROR_INTERNO', mensaje: 'Error interno.' },
        { status: 500, statusText: 'Error' },
      );
    await esperar();

    expect(texto()).toContain('No fue posible cargar las ventas');
    const reintentar = [...raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Reintentar'),
    )!;
    reintentar.click();
    await esperar();
    await responder();
    expect(filas()).toHaveLength(2);
  });
});
