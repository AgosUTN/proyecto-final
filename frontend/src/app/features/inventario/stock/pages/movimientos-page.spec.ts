import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MovimientoStockFilaDto } from '../data-access/models/stock.dto';
import MovimientosPage from './movimientos-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = () => new Promise((r) => setTimeout(r, 0));

const MOVIMIENTOS: MovimientoStockFilaDto[] = [
  {
    id: 2,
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
    id: 1,
    fecha: '2026-11-20T12:03:00.000Z',
    tipo: 'VENTA_ML',
    cantidad: -1,
    motivo: null,
    usuario: null,
    varianteId: 3,
    codigoSku: 'CRI-077-AMB-350',
    producto: 'Copa de vino Rigolleau',
    ventaId: null,
    venta: null,
  },
];

/** Salida de una venta del mostrador: informa la venta que la originó (RNS-MOV-08). */
const DE_VENTA: MovimientoStockFilaDto = {
  id: 3,
  fecha: '2026-11-29T15:10:00.000Z',
  tipo: 'VENTA_MOSTRADOR',
  cantidad: -3,
  motivo: null,
  usuario: 'lgomez',
  varianteId: 3,
  codigoSku: 'CRI-077-AMB-350',
  producto: 'Copa de vino Rigolleau',
  ventaId: 412,
  venta: 'V-00412',
};

async function crear(url = '/inventario/stock/movimientos', permisos: Permiso[] = []) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'inventario/stock', component: Vacio },
        { path: 'inventario/stock/movimientos', component: MovimientosPage },
        { path: 'ventas/:id', component: Vacio },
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

  const pedidos = (): TestRequest[] => backend.match((r) => r.url === 'stock/movimientos');
  /** Responde las solicitudes indicadas o, si no se indican, las pendientes (match las quita de la cola). */
  const responder = async (datos = MOVIMIENTOS, solicitudes: TestRequest[] = pedidos()) => {
    for (const req of solicitudes) req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    await esperar();
  };
  const filtrar = async (selector: string, valor: string) => {
    const campo = raiz.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    await esperar();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { harness, backend, raiz, pedidos, responder, filtrar, texto };
}

describe('Movimientos de stock', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista los movimientos del más reciente al más antiguo, con signo, tipo y usuario', async () => {
    const p = await crear();
    const [pedido] = p.pedidos();
    expect(pedido!.request.params.get('orden')).toBe('fecha');
    expect(pedido!.request.params.get('direccion')).toBe('desc');
    await p.responder(MOVIMIENTOS, [pedido!]);
    await p.harness.fixture.whenStable();

    const filas = [...p.raiz.querySelectorAll('tbody tr')].map((f) => f.textContent ?? '');
    expect(filas[0]).toContain('Pérdida');
    expect(filas[0]).toContain('−2');
    expect(filas[0]).toContain('mgarcia');
    expect(filas[1]).toContain('Venta en Mercado Libre');
    expect(filas[1]).toContain('Automático');
    expect(p.texto()).toContain('2 movimientos registrados. El historial es inmutable.');
  });

  it('convierte el rango de fechas en instantes de Argentina, con el día final completo', async () => {
    const p = await crear();
    await p.responder();
    await p.filtrar('input[type="date"]', '2026-11-01');
    await p.responder();
    await p.filtrar('input[type="date"][min]', '2026-11-30');

    const [pedido] = p.pedidos();
    expect(pedido!.request.params.get('desde')).toBe('2026-11-01T00:00:00-03:00');
    expect(pedido!.request.params.get('hasta')).toBe('2026-12-01T00:00:00-03:00');
    expect(TestBed.inject(Router).url).toContain('desde=2026-11-01');
    await p.responder([MOVIMIENTOS[0]!], [pedido!]);
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain('1 movimiento coincide con los filtros.');
  });

  it('con un rango invertido no consulta la API y lo advierte', async () => {
    const p = await crear('/inventario/stock/movimientos?desde=2026-11-30&hasta=2026-11-01');
    await esperar();
    expect(p.pedidos()).toHaveLength(0);
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain('La fecha final es anterior a la fecha inicial.');
  });

  it('filtra por la variante de la URL, la nombra en un chip y permite quitarla', async () => {
    const p = await crear('/inventario/stock/movimientos?varianteId=3');
    const [pedido] = p.pedidos();
    expect(pedido!.request.params.get('varianteId')).toBe('3');
    p.backend.expectOne('stock/3').flush({
      datos: { producto: 'Copa de vino Rigolleau', codigoSku: 'CRI-077-AMB-350' },
    });
    await p.responder(MOVIMIENTOS, [pedido!]);
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain('Copa de vino Rigolleau, SKU CRI-077-AMB-350');

    (p.raiz.querySelector('.chip__quitar') as HTMLButtonElement).click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/inventario/stock/movimientos');
    const [sinVariante] = p.pedidos();
    expect(sinVariante!.request.params.has('varianteId')).toBe(false);
    await p.responder(MOVIMIENTOS, [sinVariante!]);
  });

  it('RNS-MOV-08: nombra la venta que originó el movimiento y enlaza a su detalle para quien consulta las ventas', async () => {
    const p = await crear('/inventario/stock/movimientos', ['ventas:leer']);
    await p.responder([DE_VENTA, ...MOVIMIENTOS]);
    await p.harness.fixture.whenStable();

    const filas = [...p.raiz.querySelectorAll('tbody tr')];
    const enlace = filas[0]!.querySelector('a')!;
    expect(enlace.textContent?.trim()).toBe('Venta V-00412');
    expect(enlace.getAttribute('href')).toBe('/ventas/412');
    expect(filas[1]!.querySelector('a')).toBeNull();
    expect(filas[1]!.textContent).toContain('Rotura durante la reposición.');
  });

  it('RNS-MOV-08: sin acceso a las ventas, nombra la venta sin enlazarla', async () => {
    const p = await crear();
    await p.responder([DE_VENTA]);
    await p.harness.fixture.whenStable();

    const fila = p.raiz.querySelector('tbody tr')!;
    expect(fila.textContent).toContain('Venta V-00412');
    expect(fila.querySelector('a')).toBeNull();
  });

  it('filtra por la venta de la URL, la nombra en un chip y permite quitarla', async () => {
    const p = await crear('/inventario/stock/movimientos?ventaId=412');
    const [pedido] = p.pedidos();
    expect(pedido!.request.params.get('ventaId')).toBe('412');
    await p.responder([DE_VENTA], [pedido!]);
    await p.harness.fixture.whenStable();
    expect(p.raiz.querySelector('app-chip-filtro')?.textContent).toContain('Venta V-00412');
    expect(p.texto()).toContain('1 movimiento coincide con los filtros.');

    (p.raiz.querySelector('.chip__quitar') as HTMLButtonElement).click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/inventario/stock/movimientos');
    const [sinVenta] = p.pedidos();
    expect(sinVenta!.request.params.has('ventaId')).toBe(false);
    await p.responder(MOVIMIENTOS, [sinVenta!]);
  });

  it('filtra por tipo', async () => {
    const p = await crear();
    await p.responder();
    await p.filtrar('#filtro-tipo', 'PERDIDA');
    const [porTipo] = p.pedidos();
    expect(porTipo!.request.params.get('tipo')).toBe('PERDIDA');
    await p.responder([MOVIMIENTOS[0]!], [porTipo!]);
  });
});
