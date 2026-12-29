import { Component } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DialogoService, ToastService } from '@shared/ui';
import {
  CompraTiendaDto,
  ConexionTiendanubeDto,
  SincronizacionTiendanubeDto,
} from '../data-access/models/ventas.dto';
import VentasTiendaPage, { documentoDe, textoImportacion } from './ventas-tienda-page';

@Component({ template: '' })
class Vacio {}

const esperar = () => new Promise((r) => setTimeout(r, 0));

const VINCULADA: ConexionTiendanubeDto = {
  aplicacion: { appId: '12345', nombre: 'ERP del bazar', correoContacto: 'sistemas@bazar.test' },
  vinculada: true,
  servicio: 'api',
  tiendaId: '1000001',
  nombreTienda: 'Bazar Champagne',
  urlTienda: 'https://bazar.mitiendanube.com',
  permisos: ['write_products', 'read_orders'],
  fechaVinculacion: '2026-12-11T23:00:00.000Z',
};

const SINCRONIZACION: SincronizacionTiendanubeDto = {
  automatica: true,
  frecuenciaMinutos: 5,
  stockSeguridad: 2,
  horaDiaria: null,
  ultimaEjecucion: null,
  proximaEjecucion: null,
  ultimaVerificacion: null,
  conteos: {
    todos: 0,
    sinEnviar: 0,
    publicados: 0,
    pendientes: 0,
    conError: 0,
    ocultos: 0,
    desvinculados: 0,
  },
  envio: null,
  importarCompras: true,
  importarDesde: '2026-12-01',
  ultimaImportacion: '2026-12-12T17:09:00.000Z',
  conteosCompras: {
    todas: 3,
    pendientes: 1,
    pagadas: 1,
    conProblema: 1,
    canceladas: 0,
    descartadas: 0,
  },
};

const COMPRA: CompraTiendaDto = {
  id: 1,
  idExterno: '900001',
  numero: '1052',
  fechaCompra: '2026-12-10T16:40:00.000Z',
  comprador: 'Martina Gómez',
  documento: '33456789',
  entrega: 'ENVIO',
  medioPago: 'CREDITO',
  medioInformado: 'Mercado Pago · tarjeta de crédito',
  total: 48700,
  diferencia: 0,
  venta: { id: 528, numero: 'V-00528', estado: 'PENDIENTE' },
  estado: 'PENDIENTE_PAGO',
  motivo: null,
  fechaPago: null,
  fechaCancelacion: null,
  descartadaPor: null,
  fechaImportacion: '2026-12-10T16:45:00.000Z',
  fechaCambioEnTienda: null,
  url: 'https://bazar.mitiendanube.com/admin/orders/900001',
  seguimiento: null,
};

const COMPRAS: CompraTiendaDto[] = [
  COMPRA,
  {
    ...COMPRA,
    id: 2,
    numero: '1051',
    comprador: 'Carlos Ibáñez',
    entrega: 'RETIRO',
    medioPago: 'TRANSFERENCIA',
    venta: { id: 527, numero: 'V-00527', estado: 'ENTREGADA' },
    estado: 'PAGADA',
    seguimiento: {
      entrega: 'RETIRADO',
      pedidoId: null,
      operadorLogistico: null,
      codigoSeguimiento: null,
      fechaDespacho: null,
      fechaListaParaRetirar: '2026-12-10T17:00:00.000Z',
      listaParaRetirarPor: 'vsosa',
      fechaRetiro: '2026-12-10T18:00:00.000Z',
      retiroRegistradoPor: 'vsosa',
      avisos: 'INFORMADO',
      estadoEnTienda: 'DELIVERED',
      codigoInformado: null,
      ultimoAviso: '2026-12-10T18:00:30.000Z',
      pendiente: null,
      motivo: null,
    },
  },
  {
    ...COMPRA,
    id: 3,
    numero: '1049',
    comprador: 'Sofía Rinaldi',
    documento: '20314567893',
    venta: { id: 524, numero: 'V-00524', estado: 'PENDIENTE' },
    estado: 'CON_PROBLEMA',
    motivo: 'Stock insuficiente al registrar el pago de «Jarra de vidrio».',
  },
];

async function crear(
  permisos: Permiso[] = ['parametros:editar', 'ventas:cancelar'],
  sincronizacion: SincronizacionTiendanubeDto = SINCRONIZACION,
  compras: CompraTiendaDto[] = COMPRAS,
) {
  const confirmar = vi.fn(() => of(true));
  const exito = vi.fn();
  const error = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas', component: Vacio },
          { path: 'ventas/tienda-online', component: VentasTiendaPage },
          { path: 'config/integraciones/tiendanube/configuracion', component: Vacio },
          { path: 'ventas/:id', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
      { provide: DialogoService, useValue: { confirmar } },
      { provide: ToastService, useValue: { exito, error } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/tienda-online');
  await esperar();
  backend.expectOne('tiendanube/conexion').flush({ datos: VINCULADA });
  backend.expectOne('tiendanube/sincronizacion').flush({ datos: sincronizacion });
  await esperar();
  harness.fixture.detectChanges();
  await esperar();
  const conListado = sincronizacion.importarCompras || sincronizacion.conteosCompras.todas > 0;
  if (conListado)
    backend
      .expectOne((r) => r.url === 'tiendanube/compras')
      .flush({ datos: compras, total: compras.length, pagina: 1, tamanio: 25 });
  await esperar();
  await harness.fixture.whenStable();
  const raiz = harness.routeNativeElement as HTMLElement;
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (etiqueta: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(etiqueta));
  /** Abre el menú de la fila. El menú del CDK se abre en un overlay, fuera de la página. */
  const opciones = async (numero: string) => {
    (
      raiz.querySelector(`[aria-label="Acciones de la compra n.º ${numero}"]`) as HTMLButtonElement
    ).click();
    await harness.fixture.whenStable();
    return [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')].map(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );
  };
  const accion = async (etiqueta: string) => {
    const opcion = [...document.querySelectorAll<HTMLButtonElement>('.menu-acciones button')].find(
      (b) => b.textContent?.trim() === etiqueta,
    );
    opcion!.click();
    await esperar();
  };
  return { harness, backend, raiz, texto, boton, opciones, accion, confirmar, exito, error };
}

describe('Ventas › Historial de ventas › Tienda online', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = ''));
  });

  it('decisión COMPRA_TIENDANUBE: informa la frecuencia única de la sincronización o, sin ella, la importación a pedido', async () => {
    const f = await crear(undefined, { ...SINCRONIZACION, frecuenciaMinutos: 480 });
    expect(f.texto()).toContain(
      '3 ventas ingresaron desde la tienda online. Se importan cada 8 horas.',
    );
    TestBed.resetTestingModule();
    const g = await crear(undefined, { ...SINCRONIZACION, automatica: false });
    expect(g.texto()).toContain('Se importan desde esta pantalla.');
  });

  it('muestra la importación, los filtros con su cantidad y las compras con su venta', async () => {
    const f = await crear();
    expect(f.texto()).toContain(
      '3 ventas ingresaron desde la tienda online. Se importan cada 5 minutos. 1 requiere atención.',
    );
    const filtros = [...f.raiz.querySelectorAll('.segmentado__opcion')].map((o) =>
      o.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(filtros).toEqual([
      'Todas 3',
      'Pendientes de pago 1',
      'Pagadas 1',
      'Con problema 1',
      'Canceladas 0',
      'Descartadas 0',
    ]);
    expect(f.texto()).toContain('DNI 33456789');
    expect(f.texto()).toContain('CUIT 20-31456789-3');
    expect(f.texto()).toContain('La venta queda pendiente hasta el pago.');
    expect(f.texto()).toContain('Stock insuficiente al registrar el pago de «Jarra de vidrio».');
    const venta = [...f.raiz.querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === 'V-00528',
    );
    expect(venta?.getAttribute('href')).toBe('/ventas/528');
  });

  it('decisión ENVIO_TIENDANUBE: informa debajo de la forma de entrega el paso de la entrega de la compra pagada', async () => {
    const f = await crear();
    expect(f.texto()).toContain('Retiro en el localRetirado');
    expect(f.texto()).not.toContain('Envío a domicilioPor preparar');
  });

  it('filtra por estado con la dirección y avisa las compras que requieren atención', async () => {
    const f = await crear();
    f.boton('Con problema')!.click();
    await esperar();
    const solicitud = f.backend.expectOne((r) => r.url === 'tiendanube/compras');
    expect(solicitud.request.params.get('estado')).toBe('CON_PROBLEMA');
    solicitud.flush({ datos: [COMPRAS[2]], total: 1, pagina: 1, tamanio: 25 });
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('1 compra requiere atención.');
    expect(f.texto()).toContain('Reintentar una compra después de resolver su motivo');
  });

  it('importa las ventas de la tienda e informa el resultado', async () => {
    const f = await crear();
    f.boton('Importar ventas de la tienda')!.click();
    await esperar();
    f.backend
      .expectOne('tiendanube/compras/importar')
      .flush({ datos: { registradas: 3, conProblema: 1, actualizadas: 0 } });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith(
      'Ventas de la tienda importadas: 3 registradas como ventas y 1 con problema.',
    );
    f.backend.expectOne('tiendanube/sincronizacion').flush({ datos: SINCRONIZACION });
    f.backend
      .expectOne((r) => r.url === 'tiendanube/compras')
      .flush({ datos: COMPRAS, total: 3, pagina: 1, tamanio: 25 });
  });

  it('ofrece reintentar y descartar solo las compras con problema', async () => {
    const f = await crear();
    expect(await f.opciones('1052')).toEqual(['Ver venta V-00528', 'Ver en Tiendanube']);
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = ''));
    expect(await f.opciones('1049')).toEqual([
      'Ver venta V-00524',
      'Ver en Tiendanube',
      'Reintentar',
      'Descartar compra',
    ]);
  });

  it('descarta una compra con problema después de confirmarlo', async () => {
    const f = await crear();
    await f.opciones('1049');
    await f.accion('Descartar compra');
    expect(f.confirmar).toHaveBeenCalledWith({
      titulo: 'Descartar la compra n.º 1049',
      mensaje:
        'La compra no se registra como venta y la venta pendiente V-00524 se cancela. La compra se conserva en Tiendanube, donde debe cancelarse y reintegrarse el pago. Acción irreversible.',
      accion: 'Descartar compra',
      peligro: true,
    });
    f.backend
      .expectOne('tiendanube/compras/3/descartar')
      .flush({ datos: { ...COMPRAS[2], estado: 'DESCARTADA' } });
    await esperar();
    expect(f.exito).toHaveBeenCalledWith('Compra descartada.');
    f.backend.expectOne('tiendanube/sincronizacion').flush({ datos: SINCRONIZACION });
    f.backend
      .expectOne((r) => r.url === 'tiendanube/compras')
      .flush({ datos: COMPRAS, total: 3, pagina: 1, tamanio: 25 });
  });

  it('con el permiso de editar ventas, ofrece editar la venta de una compra con problema', async () => {
    const f = await crear(['parametros:editar', 'ventas:editar']);
    expect((await f.opciones('1049'))[0]).toBe('Editar venta');
  });

  it('sin una venta registrada, ofrece completar la compra', async () => {
    const f = await crear(['parametros:editar', 'ventas:editar'], undefined, [
      { ...COMPRAS[2], venta: null },
    ]);
    expect((await f.opciones('1049'))[0]).toBe('Completar compra');
  });

  it('sin el permiso de cancelar ventas no ofrece descartar', async () => {
    const f = await crear(['parametros:editar']);
    expect(await f.opciones('1049')).not.toContain('Descartar compra');
  });

  it('con la importación desactivada y sin ventas invita a configurarla', async () => {
    const f = await crear(undefined, {
      ...SINCRONIZACION,
      importarCompras: false,
      conteosCompras: { ...SINCRONIZACION.conteosCompras, todas: 0 },
    });
    expect(f.texto()).toContain('La importación de las ventas de la tienda está desactivada.');
    expect(f.texto()).toContain('Las ventas de la tienda no se importan');
    expect(f.texto()).toContain('Configurar la importación');
    expect(f.boton('Importar ventas de la tienda')).toBeUndefined();
  });

  it('sin el permiso de editar parámetros no ofrece configurar la importación', async () => {
    const f = await crear(['ventas:leer'], {
      ...SINCRONIZACION,
      importarCompras: false,
      conteosCompras: { ...SINCRONIZACION.conteosCompras, todas: 0 },
    });
    expect(f.texto()).toContain('La importación se activa en Configuración › Integraciones');
    expect(f.texto()).not.toContain('Configurar la importación');
  });

  it('pasa a las ventas registradas desde su pestaña', async () => {
    const f = await crear();
    f.boton('Ventas registradas')!.click();
    await f.harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/ventas');
  });
});

describe('Textos de las ventas de la tienda', () => {
  it('identifica al comprador con su DNI o su CUIT', () => {
    expect(documentoDe('30111222')).toBe('DNI 30111222');
    expect(documentoDe('20314567893')).toBe('CUIT 20-31456789-3');
    expect(documentoDe(null)).toBeNull();
  });

  it('resume la importación', () => {
    expect(textoImportacion({ registradas: 1, conProblema: 0, actualizadas: 2 })).toBe(
      'Ventas de la tienda importadas: 1 registrada como venta y 2 actualizadas.',
    );
    expect(textoImportacion({ registradas: 0, conProblema: 0, actualizadas: 0 })).toBe(
      'Importación completada, sin ventas nuevas ni modificadas.',
    );
  });
});
