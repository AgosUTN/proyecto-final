import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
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
import { BehaviorSubject } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { StockDetalleDto, StockFilaDto } from '../data-access/models/stock.dto';
import StockPage from './stock-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = () => new Promise((r) => setTimeout(r, 0));

function fila(cambios: Partial<StockFilaDto> = {}): StockFilaDto {
  return {
    varianteId: 3,
    productoId: 1,
    producto: 'Copa de vino Rigolleau',
    codigoSku: 'CRI-077-AMB-350',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    categoria: 'Cristalería',
    activo: true,
    disponible: 4,
    reservada: 0,
    pendientePago: 0,
    pendiente: 0,
    totalProducto: 9,
    stockMinimoProducto: 12,
    nivel: 'BAJO',
    ultimaActualizacion: '2026-11-28T19:42:00.000Z',
    precioVigente: 4500.5,
    ...cambios,
  };
}

const FILAS: StockFilaDto[] = [
  fila(),
  fila({
    varianteId: 4,
    productoId: 2,
    codigoSku: 'TEX-012-AZU',
    producto: 'Repasador de algodón',
    color: 'Azul',
    tamanio: null,
    disponible: 0,
    totalProducto: 0,
    stockMinimoProducto: 20,
    nivel: 'SIN_STOCK',
    activo: false,
  }),
];

const DETALLE: StockDetalleDto = {
  ...fila(),
  precioVigente: 4500.5,
  ultimosMovimientos: [
    {
      id: 10,
      fecha: '2026-11-28T19:42:00.000Z',
      tipo: 'PERDIDA',
      cantidad: -2,
      motivo: 'Rotura durante la reposición.',
      usuario: 'mgarcia',
      varianteId: 3,
      codigoSku: 'CRI-077-AMB-350',
      producto: 'Copa de vino Rigolleau',
      ventaId: null,
      venta: null,
    },
    {
      id: 9,
      fecha: '2026-11-27T15:10:00.000Z',
      tipo: 'VENTA_MOSTRADOR',
      cantidad: -3,
      motivo: null,
      usuario: 'lgomez',
      varianteId: 3,
      codigoSku: 'CRI-077-AMB-350',
      producto: 'Copa de vino Rigolleau',
      ventaId: 412,
      venta: 'V-00412',
    },
  ],
};

async function crear(
  permisos: Permiso[] = ['stock:leer', 'stock:ajustar'],
  url = '/inventario/stock',
  escritorio = false,
) {
  const pantalla = new BehaviorSubject<BreakpointState>({ matches: escritorio, breakpoints: {} });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'inventario/stock', component: StockPage },
        { path: 'inventario/stock/movimientos', component: Vacio },
        { path: 'inventario/productos', component: Vacio },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
      { provide: BreakpointObserver, useValue: { observe: () => pantalla } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const raiz = harness.routeNativeElement as HTMLElement;

  const listados = (): TestRequest[] => backend.match((r) => r.url === 'stock');
  const responderListado = async (datos = FILAS) => {
    for (const req of listados()) req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    await esperar();
  };
  const responderInicio = async () => {
    backend
      .expectOne('stock/resumen')
      .flush({ datos: { variantes: 2, productos: 2, sinStock: 1, bajoMinimo: 1 } });
    backend
      .expectOne((r) => r.url === 'categorias')
      .flush({
        datos: [{ id: 2, nombre: 'Cristalería', padre: null }],
        total: 1,
        pagina: 1,
        tamanio: 100,
      });
    await responderListado();
  };
  /** Filas de variantes, sin las de producto que las agrupan. */
  const filas = () => [...raiz.querySelectorAll('tbody tr:not(.tabla__grupo)')] as HTMLElement[];
  const grupos = () => [...raiz.querySelectorAll('tbody tr.tabla__grupo')] as HTMLElement[];
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';

  return {
    harness,
    backend,
    raiz,
    listados,
    responderListado,
    responderInicio,
    filas,
    grupos,
    texto,
  };
}

describe('Stock por variante', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra la bajada con el resumen y agrupa las variantes bajo su producto con el total y el mínimo', async () => {
    const p = await crear();
    await p.responderInicio();
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain(
      '2 variantes en 2 productos. 1 variante no tiene unidades disponibles y 1 pertenece a un producto por debajo de su stock mínimo.',
    );
    expect(p.grupos()).toHaveLength(2);
    const grupo = p.grupos()[0]!.textContent?.replace(/\s+/g, ' ');
    expect(grupo).toContain('Copa de vino Rigolleau');
    expect(grupo).toContain('9');
    expect(grupo).toContain('12');
    expect(grupo).toContain('Stock bajo');
    expect(p.grupos()[1]!.textContent).toContain('Sin stock');

    expect(p.filas()).toHaveLength(2);
    expect(p.filas()[0]!.querySelector('.stock__sku')?.textContent).toBe('CRI-077-AMB-350');
    expect(p.filas()[0]!.textContent).toContain('Ámbar · 350 ml');
    expect(p.filas()[0]!.querySelector('app-sello')).toBeNull();
    expect(p.filas()[1]!.textContent).toContain('Sin stock');
    expect(p.filas()[1]!.textContent).toContain('Inactiva');
  });

  it('con otro orden no agrupa: cada fila lleva su producto y su sello de nivel', async () => {
    const p = await crear(undefined, '/inventario/stock?orden=disponible');
    await p.responderInicio();
    await p.harness.fixture.whenStable();
    expect(p.grupos()).toHaveLength(0);
    expect(p.filas()).toHaveLength(2);
    expect(p.filas()[0]!.textContent).toContain('Copa de vino Rigolleau');
    expect(p.filas()[0]!.textContent).toContain('CRI-077-AMB-350 · Ámbar · 350 ml');
    expect(p.filas()[0]!.textContent).toContain('Stock bajo');
  });

  it('en escritorio muestra el detalle de la primera variante una sola vez', async () => {
    const p = await crear(undefined, '/inventario/stock', true);
    await p.responderInicio();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/inventario/stock?variante=3');
    p.harness.fixture.detectChanges();
    await esperar();
    p.backend.expectOne('stock/3').flush({ datos: DETALLE });
    await p.harness.fixture.whenStable();

    (p.raiz.querySelector('.panel-detalle__cerrar') as HTMLButtonElement).click();
    await p.harness.fixture.whenStable();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/inventario/stock');
    expect(p.raiz.querySelector('app-panel-detalle')).toBeNull();
  });

  it('al elegir una variante la lleva a la URL, carga su detalle y no vuelve a pedir el listado', async () => {
    const p = await crear();
    await p.responderInicio();
    await p.harness.fixture.whenStable();

    p.filas()[0]!.click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/inventario/stock?variante=3');
    expect(p.listados()).toHaveLength(0);

    p.backend.expectOne('stock/3').flush({ datos: DETALLE });
    await p.harness.fixture.whenStable();
    const panel = p.raiz.querySelector('app-panel-detalle') as HTMLElement;
    expect(panel.textContent).toContain('SKU CRI-077-AMB-350');
    expect(panel.textContent).toContain('El producto suma 9 unidades; su mínimo es 12.');
    expect(panel.textContent).toContain('Precio vigente$4.500,50');
    expect(panel.textContent).toContain('Rotura durante la reposición.');
    expect(panel.textContent).toContain('Venta V-00412');
    expect(panel.querySelector('a')?.getAttribute('href')).toBe(
      '/inventario/stock/movimientos?varianteId=3',
    );
    expect(p.filas()[0]!.classList).toContain('tabla__fila--activa');
  });

  it('abre el detalle desde la URL y lo cierra quitando la variante', async () => {
    const p = await crear(undefined, '/inventario/stock?variante=3');
    await p.responderInicio();
    p.backend.expectOne('stock/3').flush({ datos: DETALLE });
    await p.harness.fixture.whenStable();

    (p.raiz.querySelector('.panel-detalle__cerrar') as HTMLButtonElement).click();
    await p.harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/inventario/stock');
    expect(p.raiz.querySelector('app-panel-detalle')).toBeNull();
  });

  it('ofrece «Ajustar stock» solo con stock:ajustar', async () => {
    const p = await crear(['stock:leer'], '/inventario/stock?variante=3');
    await p.responderInicio();
    p.backend.expectOne('stock/3').flush({ datos: DETALLE });
    await p.harness.fixture.whenStable();
    expect(p.raiz.querySelector('.stock__ajustar')).toBeNull();
    expect(p.texto()).toContain('Últimos movimientos');
  });

  it('filtra por nivel en la URL y en la API, sin enviar la variante elegida como filtro', async () => {
    const p = await crear(undefined, '/inventario/stock?variante=3');
    await p.responderInicio();
    p.backend.expectOne('stock/3').flush({ datos: DETALLE });
    await p.harness.fixture.whenStable();

    const sinStock = [...p.raiz.querySelectorAll<HTMLButtonElement>('.segmentado__opcion')].find(
      (b) => b.textContent?.includes('Sin stock'),
    )!;
    expect(sinStock.textContent?.replace(/\s+/g, ' ').trim()).toBe('Sin stock 1');
    sinStock.click();
    await esperar();

    expect(TestBed.inject(Router).url).toContain('nivel=SIN_STOCK');
    const [pedido] = p.listados();
    expect(pedido!.request.params.get('nivel')).toBe('SIN_STOCK');
    expect(pedido!.request.params.has('variante')).toBe(false);
    pedido!.flush({ datos: [FILAS[1]], total: 1, pagina: 1, tamanio: 25 });
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain('1 variante coincide con los filtros.');
  });

  it('en escritorio, si el filtro deja fuera a la variante elegida, muestra la primera del resultado', async () => {
    const p = await crear(undefined, '/inventario/stock?variante=3', true);
    await p.responderInicio();
    p.backend.expectOne('stock/3').flush({ datos: DETALLE });
    await p.harness.fixture.whenStable();

    [...p.raiz.querySelectorAll<HTMLButtonElement>('.segmentado__opcion')]
      .find((b) => b.textContent?.includes('Sin stock'))!
      .click();
    await esperar();
    const otra = FILAS[1]!;
    await p.responderListado([otra]);
    await esperar();

    expect(TestBed.inject(Router).url).toContain(`variante=${otra.varianteId}`);
    p.harness.fixture.detectChanges();
    await esperar();
    p.backend.expectOne(`stock/${otra.varianteId}`).flush({ datos: { ...DETALLE, ...otra } });
    await p.harness.fixture.whenStable();
    expect(p.filas()[0]!.classList).toContain('tabla__fila--activa');
  });

  it('fuera de escritorio, si el filtro deja fuera a la variante elegida, cierra su detalle', async () => {
    const p = await crear(undefined, '/inventario/stock?variante=3');
    await p.responderInicio();
    p.backend.expectOne('stock/3').flush({ datos: DETALLE });
    await p.harness.fixture.whenStable();

    [...p.raiz.querySelectorAll<HTMLButtonElement>('.segmentado__opcion')]
      .find((b) => b.textContent?.includes('Sin stock'))!
      .click();
    await esperar();
    await p.responderListado([FILAS[1]!]);
    await esperar();

    expect(TestBed.inject(Router).url).not.toContain('variante=');
    p.harness.fixture.detectChanges();
    await esperar();
    expect(p.raiz.querySelector('app-panel-detalle')).toBeNull();
  });

  it('conserva el detalle de la variante elegida si el filtro la mantiene en el listado', async () => {
    const p = await crear(undefined, '/inventario/stock?variante=3', true);
    await p.responderInicio();
    p.backend.expectOne('stock/3').flush({ datos: DETALLE });
    await p.harness.fixture.whenStable();

    [...p.raiz.querySelectorAll<HTMLButtonElement>('.segmentado__opcion')]
      .find((b) => b.textContent?.includes('Sin stock'))!
      .click();
    await esperar();
    await p.responderListado([FILAS[0]!]);
    await esperar();

    expect(TestBed.inject(Router).url).toContain('variante=3');
  });

  it('ante un error al cargar ofrece reintentar', async () => {
    const p = await crear();
    p.backend
      .expectOne('stock/resumen')
      .flush({ datos: { variantes: 0, productos: 0, sinStock: 0, bajoMinimo: 0 } });
    p.backend
      .expectOne((r) => r.url === 'categorias')
      .flush({ datos: [], total: 0, pagina: 1, tamanio: 100 });
    for (const req of p.listados()) {
      req.flush(
        { status: 500, code: 'ERROR_INTERNO', mensaje: 'x' },
        { status: 500, statusText: 'Error' },
      );
    }
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain('No fue posible cargar el stock');

    const reintentar = [...p.raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Reintentar'),
    );
    reintentar!.click();
    await esperar();
    await p.responderListado();
    await p.harness.fixture.whenStable();
    expect(p.filas()).toHaveLength(2);
  });
});
