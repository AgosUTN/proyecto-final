import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DialogoService, ToastService } from '@shared/ui';
import { of } from 'rxjs';
import { IncidenciaDto, Resolucion, ResolucionDto } from '../data-access/models/recepcion.dto';
import IncidenciasPage from './incidencias-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const ORDEN = {
  id: 77,
  numeroOrden: 'OC-2026-0014',
  estado: 'PARCIALMENTE_RECIBIDA' as const,
  cerrable: true,
};

function incidencia(cambios: Partial<IncidenciaDto> = {}): IncidenciaDto {
  return {
    lineaId: 31,
    recepcionId: 9,
    numeroRemito: '0001-00004521',
    fechaRecepcion: '2026-12-10',
    proveedorId: 4,
    proveedor: 'Cristalería del Sur S.A.',
    orden: ORDEN,
    varianteId: 10,
    codigoSku: 'CRI-077-AMB-350',
    productoId: 1,
    producto: 'Copa de vino',
    color: 'Ámbar',
    material: null,
    tamanio: '350 ml',
    estadoProducto: 'DANADO',
    cantidadRemito: 0,
    cantidadRecibida: 2,
    noConformes: 2,
    faltante: 0,
    observacion: 'Pie astillado.',
    resolucionesPermitidas: [
      'ACEPTADO',
      'NOTA_CREDITO_PROVEEDOR',
      'DEVOLUCION_AL_PROVEEDOR',
      'ESPERAR_REPOSICION',
    ],
    ...cambios,
  };
}

const INCIDENCIAS = [
  incidencia(),
  incidencia({
    lineaId: 32,
    codigoSku: 'CRI-081-TRA-220',
    producto: 'Copa de champagne',
    color: null,
    tamanio: null,
    estadoProducto: 'CONFORME',
    cantidadRemito: 24,
    cantidadRecibida: 21,
    noConformes: 0,
    faltante: 3,
    observacion: null,
  }),
  incidencia({
    lineaId: 40,
    recepcionId: 8,
    numeroRemito: 'R-310',
    orden: null,
    producto: 'Jarra',
    estadoProducto: 'INCORRECTO',
  }),
];

async function crear(
  url = '/inventario/recepciones/incidencias',
  permisos: Permiso[] = ['recepciones:resolver', 'compras:gestionar', 'proveedores:gestionar'],
  resolucion: Resolucion = 'DEVOLUCION_AL_PROVEEDOR',
) {
  const dto: ResolucionDto = { resolucion, fechaEntregaComprometida: null, observacion: null };
  const abrirDrawer = vi.fn(() => ({ closed: of(dto) }));
  const exito = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'inventario/recepciones', component: Vacio },
        { path: 'inventario/recepciones/incidencias', component: IncidenciasPage },
        { path: 'inventario/recepciones/:id/ver', component: Vacio },
        { path: 'compras/ordenes/:id/ver', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
      { provide: DialogoService, useValue: { abrirDrawer } },
      { provide: ToastService, useValue: { exito } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const pedidos = () => backend.match((r) => r.url === 'recepciones/incidencias');
  const responder = async (datos = INCIDENCIAS) => {
    for (const req of pedidos()) req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    backend
      .match((r) => r.url === 'proveedores')
      .forEach((r) => r.flush({ datos: [], total: 0, pagina: 1, tamanio: 100 }));
    await esperar();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const abrirMenu = async (variante: string) => {
    (raiz.querySelector(`[aria-label="Acciones de ${variante}"]`) as HTMLButtonElement).click();
    await esperar();
    return [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')];
  };
  /** Pulsa «Resolver» en la copa dañada; el drawer simulado confirma la resolución. */
  const resolver = async () => {
    const [accion] = await abrirMenu('Copa de vino · Ámbar · 350 ml');
    accion.click();
    await esperar();
    return backend.expectOne('recepciones/lineas/31/resolucion');
  };
  const recepcion = (cambios: object = {}) => ({
    datos: { id: 9, ordenes: [ORDEN], lineas: [{ id: 31, resolucion }], ...cambios },
  });
  return {
    backend,
    raiz,
    abrirDrawer,
    exito,
    dto,
    pedidos,
    responder,
    texto,
    abrirMenu,
    resolver,
    recepcion,
  };
}

describe('Bandeja de incidencias', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('agrupa las incidencias por recepción, con su estado y las unidades para resolver', async () => {
    const f = await crear();
    await f.responder();
    expect(f.texto()).toContain('3 incidencias para resolver');

    const grupos = [...f.raiz.querySelectorAll('.tabla__grupo')].map(
      (g) => g.textContent?.replace(/\s+/g, ' ') ?? '',
    );
    expect(grupos).toHaveLength(2);
    expect(grupos[0]).toContain('Remito 0001-00004521');
    expect(grupos[0]).toContain('Cristalería del Sur S.A., 10/12/2026');
    expect(grupos[1]).toContain('Remito R-310');

    expect(f.texto()).toContain('Dañado');
    expect(f.texto()).toContain('2 dañadas');
    expect(f.texto()).toContain('Pie astillado.');
    expect(f.texto()).toContain('Faltante');
    expect(f.texto()).toContain('3 faltantes');
    expect(f.raiz.querySelector('a[href="/compras/ordenes/77/ver"]')).not.toBeNull();
  });

  it('filtra por la recepción desde la que se abre y permite quitar el filtro', async () => {
    const f = await crear('/inventario/recepciones/incidencias?recepcionId=9');
    const [pedido] = f.pedidos();
    expect(pedido.request.params.get('recepcionId')).toBe('9');
    pedido.flush({ datos: INCIDENCIAS.slice(0, 2), total: 2, pagina: 1, tamanio: 25 });
    await f.responder();

    const chip = f.raiz.querySelector('app-chip-filtro') as HTMLElement;
    expect(chip.textContent).toContain('Remito 0001-00004521');
    chip.querySelector('button')!.click();
    await esperar();
    const [sinFiltro] = f.pedidos();
    expect(sinFiltro.request.params.has('recepcionId')).toBe(false);
    sinFiltro.flush({ datos: INCIDENCIAS, total: 3, pagina: 1, tamanio: 25 });
    await esperar();
  });

  it('resuelve la incidencia y ofrece la ficha de la orden para cerrarla con faltante', async () => {
    const f = await crear();
    await f.responder();
    const solicitud = await f.resolver();
    expect(f.abrirDrawer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ data: INCIDENCIAS[0] }),
    );
    expect(solicitud.request.method).toBe('POST');
    expect(solicitud.request.body).toEqual(f.dto);
    solicitud.flush(f.recepcion());
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Incidencia resuelta.');

    await f.responder(INCIDENCIAS.slice(1));
    expect(f.texto()).toContain('La orden OC-2026-0014 queda parcialmente recibida.');
    const enlace = f.raiz.querySelector('app-alerta a') as HTMLAnchorElement;
    expect(enlace.getAttribute('href')).toBe('/compras/ordenes/77/ver');
  });

  it('al esperar la reposición no propone cerrar la orden, que tiene que admitir otro remito', async () => {
    const f = await crear(undefined, undefined, 'ESPERAR_REPOSICION');
    await f.responder();
    (await f.resolver()).flush(f.recepcion());
    await esperar();
    await f.responder(INCIDENCIAS.slice(1));
    expect(f.raiz.querySelector('app-alerta')).toBeNull();
  });

  it('informa el rechazo de la API y actualiza la bandeja', async () => {
    const f = await crear();
    await f.responder();
    (await f.resolver()).flush(
      { status: 409, code: 'RECEPCION_LINEA_RESUELTA', mensaje: 'Ya resuelta.' },
      { status: 409, statusText: 'Conflict' },
    );
    await esperar();
    await f.responder(INCIDENCIAS.slice(1));
    expect(f.raiz.querySelector('[role="alert"]')?.textContent).toContain(
      'La incidencia no se resolvió.',
    );
    expect(f.exito).not.toHaveBeenCalled();
  });

  it('sin compras:gestionar no enlaza ni ofrece la orden de compra', async () => {
    const f = await crear(undefined, ['recepciones:resolver']);
    await f.responder();
    expect(f.texto()).toContain('OC-2026-0014');
    expect(f.raiz.querySelector('a[href="/compras/ordenes/77/ver"]')).toBeNull();
    const acciones = await f.abrirMenu('Copa de vino · Ámbar · 350 ml');
    expect(acciones.map((b) => b.textContent?.trim())).toEqual(['Resolver', 'Ver recepción']);
  });
});
