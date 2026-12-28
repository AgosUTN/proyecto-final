import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { DialogoService, ToastService } from '@shared/ui';
import { CondicionPagoFilaDto } from '../data-access/models/condicion-pago.dto';
import CondicionesPagoPage from './condiciones-pago-page';

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const CONDICIONES: CondicionPagoFilaDto[] = [
  {
    id: 1,
    nombre: 'Contado',
    cantidadCuotas: 1,
    diasPrimeraCuota: 0,
    diasEntreCuotas: 0,
    activo: true,
  },
  {
    id: 2,
    nombre: '3 cuotas a 30 días',
    cantidadCuotas: 3,
    diasPrimeraCuota: 30,
    diasEntreCuotas: 30,
    activo: false,
  },
];

async function crear(url = '/compras/proveedores/condiciones-de-pago') {
  const abrirDrawer = vi.fn(() => ({
    closed: of({ ...CONDICIONES[1], fechaUltimaModificacion: '' }),
  }));
  const exito = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'compras/proveedores/condiciones-de-pago', component: CondicionesPagoPage },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DialogoService, useValue: { abrirDrawer } },
      { provide: ToastService, useValue: { exito } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const raiz = harness.routeNativeElement as HTMLElement;

  const pedidos = (): TestRequest[] => backend.match((r) => r.url === 'condiciones-de-pago');
  const responder = async (datos = CONDICIONES, solicitudes: TestRequest[] = pedidos()) => {
    for (const req of solicitudes)
      req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    await esperar();
    await harness.fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const rutaActual = () => TestBed.inject(Router).url;
  return { harness, raiz, pedidos, responder, texto, rutaActual, abrirDrawer, exito };
}

describe('Listado de condiciones de pago', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra cuotas, días y la columna derivada de vencimientos', async () => {
    const p = await crear();
    const [pedido] = p.pedidos();
    expect(pedido!.request.params.get('orden')).toBe('nombre');
    await p.responder(CONDICIONES, [pedido!]);

    const filas = [...p.raiz.querySelectorAll('tbody tr')].map(
      (f) => f.textContent?.replace(/\s+/g, ' ') ?? '',
    );
    expect(filas[0]).toContain('Contado');
    expect(filas[0]).toContain('0 días');
    expect(filas[0]).toContain('—');
    expect(filas[0]).toContain('El día de la factura');
    expect(filas[0]).toContain('Activa');
    expect(filas[1]).toContain('30 días');
    expect(filas[1]).toContain('A 30, 60 y 90 días de la factura');
    expect(filas[1]).toContain('Inactiva');
    expect(p.texto()).toContain('2 condiciones activas para órdenes y facturas de proveedor.');
  });

  it('«Incluir inactivas» lleva el filtro a la URL y a la consulta', async () => {
    const p = await crear();
    const [inicial] = p.pedidos();
    expect(inicial!.request.params.has('incluirInactivos')).toBe(false);
    await p.responder(CONDICIONES, [inicial!]);

    (p.raiz.querySelector('.condiciones__inactivas input') as HTMLInputElement).click();
    await esperar();
    expect(p.rutaActual()).toContain('incluirInactivos=true');
    const [conInactivas] = p.pedidos();
    expect(conInactivas!.request.params.get('incluirInactivos')).toBe('true');
    await p.responder(CONDICIONES, [conInactivas!]);
    expect(p.texto()).toContain('2 condiciones en total, incluidas las inactivas.');
  });

  it('busca por nombre después de una pausa en la escritura', async () => {
    const p = await crear();
    await p.responder();

    const buscador = p.raiz.querySelector('#buscar-condiciones') as HTMLInputElement;
    buscador.value = 'cuotas';
    buscador.dispatchEvent(new Event('input'));
    await esperar(350);
    expect(p.rutaActual()).toContain('q=cuotas');
    await p.responder([]);
    expect(p.texto()).toContain('Ninguna condición coincide con la búsqueda');
  });

  it('al crear una condición recarga el listado y confirma la acción', async () => {
    const p = await crear();
    await p.responder();

    const nueva = [...p.raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Nueva condición'),
    ) as HTMLButtonElement;
    nueva.click();
    await esperar();
    expect(p.abrirDrawer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        etiqueta: 'Nueva condición de pago',
        data: expect.objectContaining({ condicion: null }),
      }),
    );
    expect(p.exito).toHaveBeenCalledWith('Condición de pago creada.');
    await p.responder();
  });

  it('muestra el error de carga con la acción Reintentar', async () => {
    const p = await crear();
    p.pedidos()[0]!.flush(
      { status: 500, code: 'ERROR_INTERNO', mensaje: 'Error.' },
      { status: 500, statusText: 'Error' },
    );
    await esperar();
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain('No fue posible cargar las condiciones de pago');
    expect(p.texto()).toContain('Reintentar');
  });
});
