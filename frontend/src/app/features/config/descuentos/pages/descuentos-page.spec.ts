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
import { DescuentoDetalleDto, DescuentoFilaDto } from '../data-access/models/descuento.dto';
import DescuentosPage from './descuentos-page';

const esperar = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const DESCUENTOS: DescuentoFilaDto[] = [
  {
    id: 1,
    nombre: 'Semana de la cristalería',
    tipoDescuento: 'PORCENTAJE',
    valor: 15,
    aplicableA: 'CATEGORIA',
    alcance: 'Cristalería',
    cantidadMinimaCompra: 1,
    fechaInicio: '2026-12-01',
    fechaFin: '2026-12-31',
    fechaCancelacion: null,
    estado: 'VIGENTE',
  },
  {
    id: 2,
    nombre: 'Liquidación de copas',
    tipoDescuento: 'FIJO_MONTO',
    valor: 350,
    aplicableA: 'PRODUCTO',
    alcance: 'Copa de vino Rigolleau',
    cantidadMinimaCompra: 6,
    fechaInicio: '2026-11-01',
    fechaFin: '2026-11-30',
    fechaCancelacion: null,
    estado: 'FINALIZADO',
  },
];

const DETALLE: DescuentoDetalleDto = {
  ...DESCUENTOS[0]!,
  categoria: { id: 4, nombre: 'Cristalería' },
  producto: null,
  variante: null,
  fechaUltimaModificacion: '2026-12-10T12:00:00.000Z',
};

async function crear(url = '/config/descuentos') {
  const abrirDrawer = vi.fn(() => ({ closed: of(DETALLE) }));
  const confirmar = vi.fn(() => of(true));
  const exito = vi.fn();
  const error = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'config/descuentos', component: DescuentosPage }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DialogoService, useValue: { abrirDrawer, confirmar } },
      { provide: ToastService, useValue: { exito, error } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const raiz = harness.routeNativeElement as HTMLElement;

  const pedidos = (): TestRequest[] => backend.match((r) => r.url === 'descuentos');
  const responder = async (datos = DESCUENTOS, solicitudes: TestRequest[] = pedidos()) => {
    for (const req of solicitudes)
      req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    await esperar();
    await harness.fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const rutaActual = () => TestBed.inject(Router).url;
  const boton = (etiqueta: string) =>
    [...raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(etiqueta),
    ) as HTMLButtonElement;
  return {
    harness,
    raiz,
    backend,
    pedidos,
    responder,
    texto,
    rutaActual,
    boton,
    abrirDrawer,
    confirmar,
    exito,
  };
}

/** Abre el menú de acciones de una fila y devuelve sus opciones. */
async function menuDeFila(raiz: HTMLElement, indice: number) {
  const fila = raiz.querySelectorAll('tbody tr')[indice]!;
  (fila.querySelector('app-menu-acciones button') as HTMLButtonElement).click();
  await esperar();
  return [...document.querySelectorAll('[role="menuitem"]')] as HTMLButtonElement[];
}

describe('Listado de promociones', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra alcance, valor, cantidad mínima, vigencia y estado, ordenado por inicio descendente', async () => {
    const p = await crear();
    const [pedido] = p.pedidos();
    expect(pedido!.request.params.get('orden')).toBe('fechaInicio');
    expect(pedido!.request.params.get('direccion')).toBe('desc');
    await p.responder(DESCUENTOS, [pedido!]);

    const filas = [...p.raiz.querySelectorAll('tbody tr')].map(
      (f) => f.textContent?.replace(/\s+/g, ' ') ?? '',
    );
    expect(filas[0]).toContain('Cristalería');
    expect(filas[0]).toContain('15 %');
    expect(filas[0]).toContain('Desde 1 unidad');
    expect(filas[0]).toContain('01/12/2026 al 31/12/2026');
    expect(filas[0]).toContain('Vigente');
    expect(filas[1]).toContain('$350 por unidad');
    expect(filas[1]).toContain('Desde 6 unidades');
    expect(filas[1]).toContain('Finalizado');
    expect(p.texto()).toContain(
      '2 promociones en total. Si varias alcanzan a una línea, rige el de mayor beneficio.',
    );
  });

  it('el filtro de estado va a la URL y a la consulta', async () => {
    const p = await crear();
    await p.responder();

    p.boton('Vigentes').click();
    await esperar();
    expect(p.rutaActual()).toContain('estado=VIGENTE');
    const [filtrado] = p.pedidos();
    expect(filtrado!.request.params.get('estado')).toBe('VIGENTE');
    await p.responder([DESCUENTOS[0]!], [filtrado!]);
    expect(p.texto()).toContain('1 promoción rige hoy en el mostrador y en las redes sociales.');
  });

  it('un descuento finalizado solo ofrece «Ver»', async () => {
    const p = await crear();
    await p.responder();
    const opciones = await menuDeFila(p.raiz, 1);
    expect(opciones.map((o) => o.textContent?.trim())).toEqual(['Ver']);
  });

  it('«Editar» carga el detalle, abre el drawer y confirma los cambios', async () => {
    const p = await crear();
    await p.responder();
    const opciones = await menuDeFila(p.raiz, 0);
    opciones.find((o) => o.textContent?.includes('Editar'))!.click();
    await esperar();
    p.backend.expectOne('descuentos/1').flush({ datos: DETALLE });
    await esperar();
    expect(p.abrirDrawer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        etiqueta: 'Editar la promoción Semana de la cristalería',
        data: expect.objectContaining({ descuento: DETALLE, lectura: false }),
      }),
    );
    expect(p.exito).toHaveBeenCalledWith('Cambios guardados.');
    await p.responder();
  });

  it('«Cancelar promoción» pide confirmación y envía la cancelación', async () => {
    const p = await crear();
    await p.responder();
    const opciones = await menuDeFila(p.raiz, 0);
    opciones.find((o) => o.textContent?.includes('Cancelar promoción'))!.click();
    await esperar();
    expect(p.confirmar).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'Cancelar promoción', peligro: true }),
    );
    const cancelacion = p.backend.expectOne('descuentos/1/cancelar');
    expect(cancelacion.request.method).toBe('POST');
    cancelacion.flush({ datos: { ...DETALLE, estado: 'CANCELADO' } });
    await esperar();
    expect(p.exito).toHaveBeenCalledWith('Promoción cancelada.');
    await p.responder();
  });

  it('sin descuentos invita a crear el primero', async () => {
    const p = await crear();
    await p.responder([]);
    expect(p.texto()).toContain('Crear la primera promoción');
  });

  it('muestra el error de carga con la acción Reintentar', async () => {
    const p = await crear();
    p.pedidos()[0]!.flush(
      { status: 500, code: 'ERROR_INTERNO', mensaje: 'Error.' },
      { status: 500, statusText: 'Error' },
    );
    await esperar();
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain('No fue posible cargar las promociones');
    expect(p.texto()).toContain('Reintentar');
  });
});
