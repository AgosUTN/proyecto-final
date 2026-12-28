import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { RecepcionFilaDto } from '../data-access/models/recepcion.dto';
import RecepcionesPage from './recepciones-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function fila(cambios: Partial<RecepcionFilaDto> = {}): RecepcionFilaDto {
  return {
    id: 9,
    numeroRemito: '0001-00004521',
    fechaRecepcion: '2026-12-10',
    proveedorId: 4,
    proveedor: 'Cristalería del Sur S.A.',
    ordenes: ['OC-2026-0014', 'OC-2026-0011'],
    facturas: [],
    unidadesRecibidas: 1071,
    incidenciasPendientes: 2,
    receptor: 'jperez',
    ...cambios,
  };
}

const RECEPCIONES = [
  fila(),
  fila({ id: 8, numeroRemito: 'R-310', ordenes: [], incidenciasPendientes: 0 }),
];

async function crear(
  url = '/inventario/recepciones',
  permisos: Permiso[] = ['recepciones:registrar', 'recepciones:resolver'],
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'inventario/recepciones', component: RecepcionesPage },
        { path: 'inventario/recepciones/nueva', component: Vacio },
        { path: 'inventario/recepciones/incidencias', component: Vacio },
        { path: 'inventario/recepciones/:id/ver', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const pedidos = (): TestRequest[] => backend.match((r) => r.url === 'recepciones');
  const responder = async (datos = RECEPCIONES) => {
    for (const req of pedidos()) req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    backend
      .match((r) => r.url === 'proveedores')
      .forEach((r) =>
        r.flush({
          datos: [{ id: 4, razonSocial: 'Cristalería del Sur S.A.' }],
          total: 1,
          pagina: 1,
          tamanio: 100,
        }),
      );
    await esperar();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const abrirMenu = async (numero: string) => {
    (
      raiz.querySelector(`[aria-label="Acciones del remito ${numero}"]`) as HTMLButtonElement
    ).click();
    await esperar();
    return [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')];
  };
  return { backend, raiz, pedidos, responder, texto, abrirMenu };
}

describe('Listado de recepciones', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista las recepciones de la más reciente a la más antigua, con sus órdenes y el sello de incidencias', async () => {
    const f = await crear();
    const [pedido] = f.pedidos();
    expect(pedido.request.params.get('orden')).toBe('fecha');
    expect(pedido.request.params.get('direccion')).toBe('desc');
    pedido.flush({ datos: RECEPCIONES, total: 2, pagina: 1, tamanio: 25 });
    await f.responder();

    expect(f.texto()).toContain('2 recepciones registradas, de la más reciente a la más antigua.');
    const filas = [...f.raiz.querySelectorAll('tbody tr')].map((tr) => tr.textContent ?? '');
    expect(filas[0]).toContain('0001-00004521');
    expect(filas[0]).toContain('10/12/2026');
    expect(filas[0]).toContain('OC-2026-0014, OC-2026-0011');
    expect(filas[0]).toContain('1.071');
    expect(filas[0]).toContain('Con incidencias');
    expect(filas[1]).toContain('Sin orden');
    expect(filas[1]).not.toContain('Con incidencias');
    expect(f.raiz.querySelector('a[href="/inventario/recepciones/9/ver"]')).not.toBeNull();
    expect(
      f.raiz.querySelector('a[href="/inventario/recepciones/nueva"]')?.textContent?.trim(),
    ).toBe('Nueva recepción');
  });

  it('envía la búsqueda y los filtros de proveedor, fechas e incidencias', async () => {
    const f = await crear(
      '/inventario/recepciones?q=4521&proveedorId=4&desde=2026-12-01&hasta=2026-12-31&conIncidencias=true',
    );
    const [pedido] = f.pedidos();
    const params = pedido.request.params;
    expect(params.get('q')).toBe('4521');
    expect(params.get('proveedorId')).toBe('4');
    expect(params.get('desde')).toBe('2026-12-01');
    expect(params.get('hasta')).toBe('2026-12-31');
    expect(params.get('conIncidencias')).toBe('true');
    pedido.flush({ datos: [], total: 0, pagina: 1, tamanio: 25 });
    await f.responder();
    expect(f.texto()).toContain('Ninguna recepción coincide con los filtros');
  });

  it('el filtro «Con incidencias» se agrega y se quita de la consulta', async () => {
    const f = await crear();
    await f.responder();
    const casilla = f.raiz.querySelector('#filtro-incidencias') as HTMLInputElement;
    casilla.click();
    await esperar();
    const [conFiltro] = f.pedidos();
    expect(conFiltro.request.params.get('conIncidencias')).toBe('true');
    conFiltro.flush({ datos: [RECEPCIONES[0]], total: 1, pagina: 1, tamanio: 25 });
    await esperar();
    casilla.click();
    await esperar();
    const [sinFiltro] = f.pedidos();
    expect(sinFiltro.request.params.has('conIncidencias')).toBe(false);
    sinFiltro.flush({ datos: RECEPCIONES, total: 2, pagina: 1, tamanio: 25 });
    await esperar();
  });

  it('el menú ofrece «Ver» y, con incidencias, lleva a resolver las de esa recepción', async () => {
    const f = await crear();
    await f.responder();
    const acciones = await f.abrirMenu('0001-00004521');
    expect(acciones.map((b) => b.textContent?.trim())).toEqual(['Ver', 'Resolver incidencias']);
    acciones[1].click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/inventario/recepciones/incidencias?recepcionId=9');
  });

  it('sin recepciones:resolver no muestra las pestañas ni la resolución', async () => {
    const f = await crear('/inventario/recepciones', ['recepciones:registrar']);
    await f.responder();
    expect(f.raiz.querySelector('app-pestanas')).toBeNull();
    const acciones = await f.abrirMenu('0001-00004521');
    expect(acciones.map((b) => b.textContent?.trim())).toEqual(['Ver']);
  });

  it('sin recepciones:registrar no ofrece «Nueva recepción» ni consulta los proveedores', async () => {
    const f = await crear('/inventario/recepciones', ['recepciones:resolver']);
    expect(f.backend.match((r) => r.url === 'proveedores')).toHaveLength(0);
    await f.responder();
    expect(f.raiz.querySelector('app-pestanas')).not.toBeNull();
    expect(f.raiz.querySelector('a[href="/inventario/recepciones/nueva"]')).toBeNull();
    expect(f.raiz.querySelector('#filtro-proveedor')).toBeNull();
  });

  it('con un rango de fechas invertido no consulta la API y lo avisa', async () => {
    const f = await crear('/inventario/recepciones?desde=2026-12-31&hasta=2026-12-01');
    expect(f.pedidos()).toHaveLength(0);
    await f.responder();
    expect(f.texto()).toContain('Rango de fechas inválido.');
  });
});
