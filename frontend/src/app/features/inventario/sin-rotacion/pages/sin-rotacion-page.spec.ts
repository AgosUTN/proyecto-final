import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { ToastService } from '@shared/ui';
import { SinRotacionFilaDto } from '../data-access/models/sin-rotacion.dto';
import SinRotacionPage from './sin-rotacion-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = () => new Promise((r) => setTimeout(r, 0));

function fila(cambios: Partial<SinRotacionFilaDto> = {}): SinRotacionFilaDto {
  return {
    varianteId: 3,
    productoId: 1,
    producto: 'Copa de vino Rigolleau',
    codigoSku: 'CRI-077-AMB-350',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    categoria: 'Cristalería',
    disponible: 10,
    ultimaVenta: '2026-10-20T15:10:00.000Z',
    diasSinVenta: 54,
    costoVigente: 2100,
    valorInmovilizado: 21000,
    descuentoVigente: null,
    ...cambios,
  };
}

const FILAS = [
  fila(),
  fila({
    varianteId: 4,
    productoId: 2,
    producto: 'Repasador de algodón',
    codigoSku: 'TEX-012-AZU',
    color: 'Azul',
    tamanio: null,
    disponible: 6,
    ultimaVenta: null,
    diasSinVenta: 40,
    costoVigente: null,
    valorInmovilizado: 0,
    descuentoVigente: { nombre: 'Liquidación de textiles', porcentaje: 25 },
  }),
];

async function crear(url = '/inventario/sin-rotacion', permisos: Permiso[] = ['analisis:leer']) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'inventario/sin-rotacion', component: SinRotacionPage },
        { path: 'otra', component: Vacio },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const raiz = harness.routeNativeElement as HTMLElement;

  /** Solicitudes del listado aún sin responder. `match` las quita de la cola: se guardan hasta responderlas. */
  let pendientes: TestRequest[] = [];
  const listados = () =>
    (pendientes = [...pendientes, ...backend.match((r) => r.url === 'sin-rotacion')]);
  const responder = async (
    datos = FILAS,
    resumen = { total: datos.length, valorInmovilizado: 21000, productos: 2 },
    solicitudes = listados(),
  ) => {
    for (const req of solicitudes) req.flush({ datos, pagina: 1, tamanio: 25, ...resumen });
    pendientes = [];
    await esperar();
    harness.fixture.detectChanges();
    await harness.fixture.whenStable();
  };
  const responderInicio = async (datos = FILAS, resumen?: Parameters<typeof responder>[1]) => {
    backend
      .expectOne((r) => r.url === 'categorias')
      .flush({
        datos: [{ id: 2, nombre: 'Cristalería', padre: null }],
        total: 1,
        pagina: 1,
        tamanio: 100,
      });
    await responder(datos, resumen);
  };
  const filas = () => [...raiz.querySelectorAll('tbody tr')] as HTMLElement[];
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { harness, backend, raiz, listados, responder, responderInicio, filas, texto };
}

describe('Stock sin rotación', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('CUU8.1: consulta 30 días por defecto y muestra el valor inmovilizado total en la bajada', async () => {
    const p = await crear();
    const [req] = p.listados();
    expect(req!.request.params.get('orden')).toBe('diasSinVenta');
    expect(req!.request.params.get('direccion')).toBe('desc');
    expect(req!.request.params.has('periodo')).toBe(false);
    await p.responderInicio();

    expect(p.texto()).toContain(
      '2 variantes de 2 productos no registran ventas en los últimos 30 días e inmovilizan $21.000 al costo vigente.',
    );
    const periodo = p.raiz.querySelector('[aria-pressed="true"]');
    expect(periodo?.textContent?.trim()).toBe('30 días');

    expect(p.filas()).toHaveLength(2);
    const primera = p.filas()[0]!.textContent!.replace(/\s+/g, ' ');
    expect(primera).toContain('Copa de vino Rigolleau');
    expect(primera).toContain('CRI-077-AMB-350 · Ámbar · 350 ml');
    expect(primera).toContain('20/10/2026');
    expect(primera).toContain('54');
    expect(primera).toContain('$21.000');
    const segunda = p.filas()[1]!.textContent!.replace(/\s+/g, ' ');
    expect(segunda).toContain('Sin ventas');
    expect(segunda).toContain('Sin costo vigente');
    expect(segunda).toContain('25 %');
    expect(primera).toContain('Sin promoción');
    // Sin descuentos:editar, las filas no se seleccionan
    expect(p.raiz.querySelector('tbody input[type="checkbox"]')).toBeNull();
  });

  it('CUU8.2: con descuentos:editar, crea la promoción de liquidación de las variantes elegidas', async () => {
    const p = await crear(undefined, ['analisis:leer', 'descuentos:editar']);
    const exito = vi.spyOn(TestBed.inject(ToastService), 'exito');
    await p.responderInicio();
    const casillas = [
      ...p.raiz.querySelectorAll('tbody input[type="checkbox"]'),
    ] as HTMLInputElement[];
    expect(casillas).toHaveLength(2);
    casillas[1]!.click();
    p.harness.fixture.detectChanges();
    await p.harness.fixture.whenStable();

    const abrir = [...p.raiz.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Crear promoción de liquidación',
    ) as HTMLButtonElement;
    abrir.click();
    await esperar();
    const drawer = document.querySelector('app-crear-liquidacion') as HTMLElement;
    expect(drawer.textContent).toContain('1 variante de 1 producto');
    expect(drawer.textContent).toContain('Repasador de algodón');

    const porcentaje = drawer.querySelector(
      'input[formControlName="porcentaje"]',
    ) as HTMLInputElement;
    porcentaje.value = '40';
    porcentaje.dispatchEvent(new Event('input'));
    (drawer.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await esperar();

    const req = p.backend.expectOne('descuentos/liquidacion');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({ porcentaje: 40, varianteIds: [4] });
    req.flush({ datos: [{ id: 9 }] });
    await esperar();
    await p.responder();
    expect(document.querySelector('app-crear-liquidacion')).toBeNull();
    expect(exito).toHaveBeenCalledWith('Promoción creada para 1 variante.');
  });

  it('cambia el período en la URL y vuelve a consultar', async () => {
    const p = await crear();
    await p.responderInicio();

    const boton = [...p.raiz.querySelectorAll('.segmentado__opcion')].find(
      (b) => b.textContent?.trim() === '90 días',
    ) as HTMLButtonElement;
    boton.click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/inventario/sin-rotacion?periodo=90');
    const [req] = p.listados();
    expect(req!.request.params.get('periodo')).toBe('90');
    await p.responder([fila()], { total: 1, valorInmovilizado: 21000, productos: 1 });
    expect(p.texto()).toContain(
      '1 variante de 1 producto no registra ventas en los últimos 90 días e inmoviliza $21.000 al costo vigente.',
    );
  });

  it('filtra por categoría desde la URL e informa que no hay coincidencias', async () => {
    const p = await crear('/inventario/sin-rotacion?categoriaId=2&periodo=60');
    const [req] = p.listados();
    expect(req!.request.params.get('categoriaId')).toBe('2');
    expect(req!.request.params.get('periodo')).toBe('60');
    await p.responderInicio([], { total: 0, valorInmovilizado: 0, productos: 0 });

    expect(p.texto()).toContain(
      'Ninguna variante sin ventas en los últimos 60 días coincide con los filtros.',
    );
    const quitar = [...p.raiz.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Quitar filtros',
    ) as HTMLButtonElement;
    quitar.click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/inventario/sin-rotacion?periodo=60');
    await p.responder([], { total: 0, valorInmovilizado: 0, productos: 0 });
  });

  it('sin variantes detectadas informa que no hay stock para liquidar (CUU8.1, 1.a)', async () => {
    const p = await crear();
    await p.responderInicio([], { total: 0, valorInmovilizado: 0, productos: 0 });
    expect(p.texto()).toContain(
      'Todas las variantes con stock registraron ventas en los últimos 30 días.',
    );
    expect(p.texto()).toContain('Sin stock para liquidar');
  });

  it('ante un error de carga ofrece reintentar', async () => {
    const p = await crear();
    p.backend
      .expectOne((r) => r.url === 'categorias')
      .flush({ datos: [], total: 0, pagina: 1, tamanio: 100 });
    p.listados()[0]!.flush(
      { status: 500, code: 'ERROR_INTERNO', mensaje: 'Error.' },
      { status: 500, statusText: 'Error' },
    );
    await p.responder([], undefined, []);
    await esperar();
    p.harness.fixture.detectChanges();
    expect(p.texto()).toContain('No fue posible cargar el stock sin rotación');
    const reintentar = [...p.raiz.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Reintentar',
    ) as HTMLButtonElement;
    reintentar.click();
    await esperar();
    await p.responder();
    expect(p.filas()).toHaveLength(2);
  });
});
