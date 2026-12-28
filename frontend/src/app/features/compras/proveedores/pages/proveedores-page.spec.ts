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
import { DialogoService } from '@shared/ui';
import { of } from 'rxjs';
import { ProveedorFilaDto } from '../data-access/models/proveedor-fila.dto';
import ProveedoresPage from './proveedores-page';

@Component({ template: '' })
class Vacio {}

/** Deja correr la navegación y los efectos sin esperar las solicitudes pendientes. */
const esperar = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const PROVEEDORES: ProveedorFilaDto[] = [
  {
    id: 1,
    razonSocial: 'Cristalería del Sur S.A.',
    cuit: '20123456786',
    condicionTributaria: 'IVA',
    plazoEntregaDias: 0,
    montoMinimoCompra: 0,
    activo: true,
  },
  {
    id: 2,
    razonSocial: 'Vidrios Norte S.R.L.',
    cuit: '33693450239',
    condicionTributaria: 'MONOTRIBUTO',
    plazoEntregaDias: 5,
    montoMinimoCompra: 150000.5,
    activo: false,
  },
];

async function crear(url = '/compras/proveedores') {
  const confirmar = vi.fn(() => of(true));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'compras/proveedores', component: ProveedoresPage },
        { path: 'compras/proveedores/:id', component: Vacio },
        { path: 'compras/proveedores/:id/ver', component: Vacio },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DialogoService, useValue: { confirmar } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const raiz = harness.routeNativeElement as HTMLElement;

  const pedidos = (): TestRequest[] => backend.match((r) => r.url === 'proveedores');
  /** Responde las solicitudes del listado pendientes (match las quita de la cola). */
  const responder = async (datos = PROVEEDORES, solicitudes: TestRequest[] = pedidos()) => {
    for (const req of solicitudes)
      req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    await esperar();
    await harness.fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const rutaActual = () => TestBed.inject(Router).url;
  /** Abre el menú de la fila y ejecuta la acción. El menú del CDK se abre en un overlay, fuera de la página. */
  const accion = async (razonSocial: string, etiqueta: string) => {
    (raiz.querySelector(`[aria-label="Acciones de ${razonSocial}"]`) as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    const opcion = [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')].find(
      (b) => b.textContent?.trim() === etiqueta,
    );
    opcion!.click();
    await esperar();
  };
  return { harness, backend, raiz, pedidos, responder, texto, rutaActual, accion, confirmar };
}

describe('Listado de proveedores', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista por razón social, con el CUIT con guiones, el plazo y el monto mínimo legibles', async () => {
    const p = await crear();
    const [pedido] = p.pedidos();
    expect(pedido!.request.params.get('orden')).toBe('razonSocial');
    await p.responder(PROVEEDORES, [pedido!]);

    const filas = [...p.raiz.querySelectorAll('tbody tr')].map((f) => f.textContent ?? '');
    expect(filas[0]).toContain('20-12345678-6');
    expect(filas[0]).toContain('Inmediato');
    expect(filas[0]).toContain('Sin mínimo');
    expect(filas[0]).toContain('Activo');
    expect(filas[1]).toContain('5 días');
    expect(filas[1]).toContain('Inactivo');
    expect(p.texto()).toContain('2 proveedores activos disponibles para las órdenes de compra.');
  });

  it('lleva la condición tributaria y los inactivos a la URL y a la consulta', async () => {
    const p = await crear();
    await p.responder();

    const condicion = p.raiz.querySelector('#filtro-condicion') as HTMLSelectElement;
    condicion.value = 'EXENTO';
    condicion.dispatchEvent(new Event('change'));
    await esperar();
    expect(p.rutaActual()).toContain('condicionTributaria=EXENTO');
    const [porCondicion] = p.pedidos();
    expect(porCondicion!.request.params.get('condicionTributaria')).toBe('EXENTO');
    await p.responder([], [porCondicion!]);

    (p.raiz.querySelector('.proveedores__inactivos input') as HTMLInputElement).click();
    await esperar();
    expect(p.rutaActual()).toContain('incluirInactivos=true');
    const [conInactivos] = p.pedidos();
    expect(conInactivos!.request.params.get('incluirInactivos')).toBe('true');
    await p.responder(PROVEEDORES, [conInactivos!]);
    expect(p.texto()).toContain('2 proveedores coinciden con los filtros.');
  });

  it('busca después de una pausa en la escritura y quita los filtros sin resultados', async () => {
    const p = await crear('/compras/proveedores?condicionTributaria=IVA');
    await p.responder();

    const buscador = p.raiz.querySelector('#buscar-proveedores') as HTMLInputElement;
    buscador.value = 'aceros';
    buscador.dispatchEvent(new Event('input'));
    await esperar();
    expect(p.pedidos()).toHaveLength(0);
    await esperar(350);
    expect(p.rutaActual()).toContain('q=aceros');
    await p.responder([]);
    expect(p.texto()).toContain('Ningún proveedor coincide con los filtros');

    const quitar = [...p.raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Quitar filtros'),
    );
    quitar!.click();
    await esperar();
    expect(p.rutaActual()).not.toContain('q=');
    expect(p.rutaActual()).not.toContain('condicionTributaria');
    expect(buscador.value).toBe('');
    await p.responder();
  });

  it('ofrece «Ver» como primera acción de la fila y abre la ficha en solo lectura', async () => {
    const p = await crear();
    await p.responder();
    (
      p.raiz.querySelector(
        '[aria-label="Acciones de Cristalería del Sur S.A."]',
      ) as HTMLButtonElement
    ).click();
    await p.harness.fixture.whenStable();
    const opciones = [...document.querySelectorAll('.menu-acciones button')].map((b) =>
      b.textContent?.trim(),
    );
    expect(opciones[0]).toBe('Ver');
    (document.querySelector('.menu-acciones button') as HTMLButtonElement).click();
    await esperar();
    expect(p.rutaActual()).toBe('/compras/proveedores/1/ver');
  });

  it('elimina un proveedor activo después de confirmar y vuelve a cargar el listado', async () => {
    const p = await crear();
    await p.responder();
    await p.accion('Cristalería del Sur S.A.', 'Eliminar');

    expect(p.confirmar).toHaveBeenCalledWith(
      expect.objectContaining({ titulo: 'Eliminar proveedor', peligro: true }),
    );
    const baja = p.backend.expectOne((r) => r.method === 'DELETE' && r.url === 'proveedores/1');
    baja.flush({ datos: { baja: 'logica' } });
    await esperar();
    // Sin esperar a la página estable: la notificación de éxito queda abierta 5 segundos
    const recarga = p.pedidos();
    expect(recarga).toHaveLength(1);
    recarga[0]!.flush({ datos: PROVEEDORES, total: 2, pagina: 1, tamanio: 25 });
  });

  it('reactiva un proveedor inactivo y muestra el error de la acción si falla', async () => {
    const p = await crear();
    await p.responder();
    await p.accion('Vidrios Norte S.R.L.', 'Reactivar');

    const reactivar = p.backend.expectOne(
      (r) => r.method === 'POST' && r.url === 'proveedores/2/reactivar',
    );
    reactivar.flush(
      { status: 404, code: 'NO_ENCONTRADO', mensaje: 'El registro solicitado no existe.' },
      { status: 404, statusText: 'Not Found' },
    );
    await esperar();
    await p.harness.fixture.whenStable();
    expect(p.texto()).toContain('La acción no se completó.');
  });
});
