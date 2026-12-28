import { HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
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
import { Descargas } from '@core/http/descargas';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DialogoService, ToastService } from '@shared/ui';
import { of } from 'rxjs';
import { OrdenCompraFilaDto } from '../data-access/models/orden-compra.dto';
import OrdenesCompraPage from './ordenes-compra-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function fila(cambios: Partial<OrdenCompraFilaDto> = {}): OrdenCompraFilaDto {
  return {
    id: 77,
    numeroOrden: 'OC-2026-0014',
    fechaEmision: '2026-12-02',
    fechaEntregaEstimada: '2026-12-09',
    estado: 'ENVIADA',
    tipo: 'BIEN',
    proveedorId: 4,
    proveedor: 'Cristalería del Sur S.A.',
    montoTotal: 364800,
    ...cambios,
  };
}

const ORDENES = [
  fila(),
  fila({ id: 78, numeroOrden: 'OC-2026-0013', estado: 'PARCIALMENTE_RECIBIDA' }),
  fila({ id: 79, numeroOrden: 'OC-2026-0012', estado: 'COMPLETADA' }),
];

async function crear(
  url = '/compras/ordenes',
  permisos: Permiso[] = ['compras:gestionar', 'proveedores:gestionar'],
) {
  const confirmar = vi.fn(() => of(true));
  const abrirDrawer = vi.fn(() => ({ closed: of('El proveedor discontinuó la copa.') }));
  const exito = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'compras/ordenes', component: OrdenesCompraPage },
        { path: 'compras/ordenes/nueva', component: Vacio },
        { path: 'compras/ordenes/:id/ver', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
      { provide: DialogoService, useValue: { confirmar, abrirDrawer } },
      { provide: ToastService, useValue: { exito } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const pedidos = (): TestRequest[] => backend.match((r) => r.url === 'ordenes-compra');
  const responder = async (datos = ORDENES) => {
    for (const req of pedidos()) req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    await esperar();
  };
  const responderProveedores = async () => {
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
      raiz.querySelector(`[aria-label="Acciones de la orden ${numero}"]`) as HTMLButtonElement
    ).click();
    await esperar();
    return [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')].map((b) =>
      b.textContent?.trim(),
    );
  };
  const accion = async (numero: string, etiqueta: string) => {
    await abrirMenu(numero);
    [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')]
      .find((b) => b.textContent?.trim() === etiqueta)!
      .click();
    await esperar();
  };
  const cerrarMenu = async () => {
    // El menú del CDK atiende el teclado por keyCode, como lo informa el navegador
    document
      .querySelector('.menu-acciones')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    await esperar();
  };
  return {
    backend,
    raiz,
    confirmar,
    abrirDrawer,
    exito,
    pedidos,
    responder,
    responderProveedores,
    texto,
    abrirMenu,
    accion,
    cerrarMenu,
  };
}

describe('Listado de órdenes de compra', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista las órdenes de la más reciente a la más antigua, con su estado y su total', async () => {
    const f = await crear();
    const [pedido] = f.pedidos();
    expect(pedido.request.params.get('orden')).toBe('fecha');
    expect(pedido.request.params.get('direccion')).toBe('desc');
    pedido.flush({ datos: ORDENES, total: 3, pagina: 1, tamanio: 25 });
    await f.responderProveedores();

    expect(f.texto()).toContain(
      '3 órdenes de compra emitidas, de la más reciente a la más antigua.',
    );
    expect(f.texto()).toContain('OC-2026-0014');
    expect(f.texto()).toContain('02/12/2026');
    expect(f.texto()).toContain('Parcialmente recibida');
    expect(f.texto()).toContain('$364.800');
    expect(f.raiz.querySelector('a[href="/compras/ordenes/77/ver"]')).not.toBeNull();
    expect(f.raiz.querySelector('a[href="/compras/ordenes/nueva"]')).not.toBeNull();
    expect(
      f.raiz.querySelector('a[href="/compras/ordenes/sugerencias"]')?.textContent?.trim(),
    ).toBe('Sugerencias de reposición');
  });

  it('envía la búsqueda y los filtros de estado, proveedor y fechas', async () => {
    const f = await crear(
      '/compras/ordenes?q=cris&estado=ENVIADA&proveedorId=4&desde=2026-12-01&hasta=2026-12-31',
    );
    const [pedido] = f.pedidos();
    const params = pedido.request.params;
    expect(params.get('q')).toBe('cris');
    expect(params.get('estado')).toBe('ENVIADA');
    expect(params.get('proveedorId')).toBe('4');
    expect(params.get('desde')).toBe('2026-12-01');
    expect(params.get('hasta')).toBe('2026-12-31');
    pedido.flush({ datos: [], total: 0, pagina: 1, tamanio: 25 });
    await f.responderProveedores();
    expect(f.texto()).toContain('Ninguna orden coincide con los filtros');
  });

  it('con un rango de fechas invertido no consulta la API y lo avisa', async () => {
    const f = await crear('/compras/ordenes?desde=2026-12-31&hasta=2026-12-01');
    expect(f.pedidos()).toHaveLength(0);
    await f.responderProveedores();
    expect(f.texto()).toContain('Rango de fechas inválido.');
  });

  it('sin permiso sobre los proveedores no ofrece la emisión ni el filtro por proveedor', async () => {
    const f = await crear('/compras/ordenes', ['compras:gestionar']);
    await f.responder();
    expect(f.backend.match((r) => r.url === 'proveedores')).toHaveLength(0);
    expect(f.raiz.querySelector('#filtro-proveedor')).toBeNull();
    expect(f.raiz.querySelector('a[href="/compras/ordenes/nueva"]')).toBeNull();
  });

  it('el menú de cada fila ofrece «Ver» primero y las acciones que admite su estado', async () => {
    const f = await crear();
    await f.responder();
    await f.responderProveedores();

    expect(await f.abrirMenu('OC-2026-0014')).toEqual(['Ver', 'Descargar PDF', 'Cancelar']);
    await f.cerrarMenu();
    expect(await f.abrirMenu('OC-2026-0013')).toEqual([
      'Ver',
      'Descargar PDF',
      'Cerrar con faltante',
    ]);
    await f.cerrarMenu();
    expect(await f.abrirMenu('OC-2026-0012')).toEqual(['Ver', 'Descargar PDF']);
    document.querySelector<HTMLButtonElement>('.menu-acciones button')!.click();
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/compras/ordenes/79/ver');
  });

  it('cancela una orden enviada con confirmación y vuelve a cargar el listado', async () => {
    const f = await crear();
    await f.responder();
    await f.responderProveedores();

    await f.accion('OC-2026-0014', 'Cancelar');
    expect(f.confirmar).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'Cancelar orden', peligro: true }),
    );
    f.backend
      .expectOne((r) => r.method === 'POST' && r.url === 'ordenes-compra/77/cancelar')
      .flush({ datos: {} });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Orden cancelada.');
    await f.responder();
  });

  it('muestra el rechazo de la cancelación de una orden con documentos', async () => {
    const f = await crear();
    await f.responder();
    await f.responderProveedores();

    await f.accion('OC-2026-0014', 'Cancelar');
    f.backend
      .expectOne('ordenes-compra/77/cancelar')
      .flush(
        { status: 409, code: 'ORDEN_COMPRA_CON_DOCUMENTOS', mensaje: '' },
        { status: 409, statusText: 'Conflict' },
      );
    await esperar();
    expect(f.exito).not.toHaveBeenCalled();
    expect(f.texto()).toContain('La acción no se completó.');
    expect(f.texto()).toContain(
      'La orden de compra tiene remitos o facturas registrados y no puede cancelarse.',
    );
  });

  it('cierra con faltante una orden parcialmente recibida con el motivo del drawer', async () => {
    const f = await crear();
    await f.responder();
    await f.responderProveedores();

    await f.accion('OC-2026-0013', 'Cerrar con faltante');
    const cierre = f.backend.expectOne('ordenes-compra/78/cerrar-con-faltante');
    expect(cierre.request.body).toEqual({ motivo: 'El proveedor discontinuó la copa.' });
    cierre.flush({ datos: {} });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Orden cerrada con faltante.');
    await f.responder();
  });

  it('descarga el PDF de la fila y deshabilita su acción mientras descarga', async () => {
    const f = await crear();
    await f.responder();
    await f.responderProveedores();
    const guardar = vi
      .spyOn(TestBed.inject(Descargas), 'guardar')
      .mockImplementation(() => undefined);

    await f.accion('OC-2026-0014', 'Descargar PDF');
    const pedido = f.backend.expectOne('ordenes-compra/77/archivo');
    await f.abrirMenu('OC-2026-0014');
    const enCurso = [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')].find(
      (b) => b.textContent?.trim() === 'Descargar PDF',
    )!;
    expect(enCurso.getAttribute('aria-disabled')).toBe('true');
    await f.cerrarMenu();

    const pdf = new Blob(['%PDF'], { type: 'application/pdf' });
    pedido.flush(pdf, {
      headers: new HttpHeaders({
        'Content-Disposition': 'attachment; filename="oc-2026-0014.pdf"',
      }),
    });
    await esperar();
    expect(guardar).toHaveBeenCalledWith(
      { contenido: pdf, nombre: 'oc-2026-0014.pdf' },
      'oc-2026-0014.pdf',
    );
    await f.abrirMenu('OC-2026-0014');
    const terminada = [
      ...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button'),
    ].find((b) => b.textContent?.trim() === 'Descargar PDF')!;
    expect(terminada.getAttribute('aria-disabled')).toBeNull();
  });

  it('informa el error de la descarga con el texto del catálogo', async () => {
    const f = await crear();
    await f.responder();
    await f.responderProveedores();

    await f.accion('OC-2026-0013', 'Descargar PDF');
    const cuerpo = { status: 409, code: 'DATOS_FISCALES_INCOMPLETOS', mensaje: 'Faltan datos.' };
    f.backend
      .expectOne('ordenes-compra/78/archivo')
      .flush(new Blob([JSON.stringify(cuerpo)], { type: 'application/json' }), {
        status: 409,
        statusText: 'Conflict',
      });
    await esperar();
    expect(f.texto()).toContain('La acción no se completó.');
    expect(f.texto()).toContain('El CUIT y la razón social del negocio están pendientes.');
  });
});
