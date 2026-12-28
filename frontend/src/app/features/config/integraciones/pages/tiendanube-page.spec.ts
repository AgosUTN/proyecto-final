import { Component } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import {
  ConexionTiendanubeDto,
  PublicacionFilaDto,
  SincronizacionTiendanubeDto,
} from '../data-access/models/tiendanube.dto';
import TiendanubePage from './tiendanube-page';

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
  permisos: ['write_products'],
  fechaVinculacion: '2026-12-11T23:00:00.000Z',
};

const SINCRONIZACION: SincronizacionTiendanubeDto = {
  automatica: true,
  frecuenciaMinutos: 5,
  stockSeguridad: 2,
  horaDiaria: null,
  ultimaEjecucion: '2026-12-10T16:42:00.000Z',
  proximaEjecucion: null,
  ultimaVerificacion: null,
  conteos: {
    todos: 3,
    sinEnviar: 1,
    publicados: 1,
    pendientes: 0,
    conError: 1,
    ocultos: 0,
    desvinculados: 0,
  },
  envio: null,
  importarCompras: false,
  importarDesde: null,
  ultimaImportacion: null,
  conteosCompras: {
    todas: 0,
    pendientes: 0,
    pagadas: 0,
    conProblema: 0,
    canceladas: 0,
    descartadas: 0,
  },
};

const FILA: PublicacionFilaDto = {
  productoId: 1,
  nombre: 'Copa de vino cristal',
  codigoInterno: 'BAZ-101',
  categoria: 'Mesa › Copas',
  fotoPrincipal: null,
  activo: true,
  variantes: 2,
  precioPublicado: 16400,
  precioPropio: true,
  precioTienda: 16400,
  precioVenta: { valor: 14900, desde: '2026-12-01T12:00:00.000Z' },
  stockPublicado: 46,
  estado: 'PUBLICADO',
  pendiente: false,
  ultimoError: null,
  url: 'https://bazar.mitiendanube.com/productos/copa',
  fechaSincronizacion: '2026-12-10T16:42:00.000Z',
  fechaAgregado: '2026-12-01T12:00:00.000Z',
};

const FILAS: PublicacionFilaDto[] = [
  FILA,
  {
    ...FILA,
    productoId: 2,
    nombre: 'Fuente de cerámica',
    codigoInterno: 'BAZ-104',
    precioPropio: false,
    precioTienda: null,
    estado: 'ERROR',
    ultimoError: 'price: is invalid',
  },
  {
    ...FILA,
    productoId: 3,
    nombre: 'Mantel antimanchas',
    codigoInterno: 'BAZ-118',
    estado: 'SIN_ENVIAR',
    precioPropio: false,
    precioTienda: null,
    fechaSincronizacion: null,
    fechaAgregado: '2026-12-09T16:30:00.000Z',
  },
];

async function crear(
  permisos: Permiso[] = ['parametros:editar', 'productos:editar', 'precios:editar'],
  conexion: ConexionTiendanubeDto = VINCULADA,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'catalogo/tienda-online', component: TiendanubePage },
          { path: 'config/integraciones/tiendanube/configuracion', component: Vacio },
          { path: 'inventario/productos/:id', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/catalogo/tienda-online');
  await esperar();
  backend.expectOne('tiendanube/conexion').flush({ datos: conexion });
  backend.expectOne('tiendanube/sincronizacion').flush({ datos: SINCRONIZACION });
  await esperar();
  harness.fixture.detectChanges();
  await esperar();
  if (conexion.vinculada) {
    backend
      .expectOne((r) => r.url === 'tiendanube/publicaciones')
      .flush({ datos: FILAS, total: FILAS.length, pagina: 1, tamanio: 25 });
    backend
      .expectOne((r) => r.url === 'categorias')
      .flush({
        datos: [],
        total: 0,
        pagina: 1,
        tamanio: 100,
      });
  }
  await esperar();
  await harness.fixture.whenStable();
  const raiz = harness.routeNativeElement as HTMLElement;
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (etiqueta: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(etiqueta));
  return { harness, backend, raiz, texto, boton };
}

describe('Catálogo › Tienda online', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra el estado de la integración, los filtros con su cantidad y los productos agregados', async () => {
    const f = await crear();
    expect(f.texto()).toContain(
      'La tienda Bazar Champagne está vinculada y se sincroniza cada 5 minutos. 1 producto publicado; 1 sin enviar y 1 con error.',
    );
    expect(f.texto()).toContain('Activa, cada 5 minutos');
    expect(f.texto()).toContain('2 unidades por variante');
    const filtros = [...f.raiz.querySelectorAll('.segmentado__opcion')].map((o) =>
      o.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(filtros).toEqual([
      'Todos 3',
      'Publicados 1',
      'Pendientes 0',
      'Con error 1',
      'Ocultos 0',
      'Desvinculados 0',
      'Sin enviar 1',
    ]);
    expect(f.texto()).toContain('Precio propio');
    expect(f.texto()).toContain('price: is invalid');
    expect(f.texto()).toContain('Agregado el');
    const enlace = f.raiz.querySelector('a.integracion__nombre') as HTMLAnchorElement;
    expect(enlace.getAttribute('href')).toBe('/inventario/productos/1');
  });

  it('filtra por estado con la dirección', async () => {
    const f = await crear();
    f.boton('Con error')!.click();
    await esperar();
    const solicitud = f.backend.expectOne((r) => r.url === 'tiendanube/publicaciones');
    expect(solicitud.request.params.get('estado')).toBe('ERROR');
    solicitud.flush({ datos: [FILAS[1]], total: 1, pagina: 1, tamanio: 25 });
  });

  it('envía los productos seleccionados en segundo plano', async () => {
    const f = await crear();
    (
      f.raiz.querySelector(
        '[aria-label="Seleccionar todas las filas de esta página"]',
      ) as HTMLInputElement
    ).click();
    await esperar();
    f.boton('Actualizar seleccionados')!.click();
    await esperar();
    const solicitud = f.backend.expectOne('tiendanube/publicaciones/enviar');
    expect(solicitud.request.body).toEqual({ productoIds: [1, 2, 3] });
    solicitud.flush({ datos: { solicitados: 3 } });
    await esperar();
    f.backend.expectOne('tiendanube/sincronizacion').flush({
      datos: { ...SINCRONIZACION, envio: { total: 3, restantes: 3 } },
    });
    f.backend
      .expectOne((r) => r.url === 'tiendanube/publicaciones')
      .flush({ datos: FILAS, total: 3, pagina: 1, tamanio: 25 });
    await f.harness.fixture.whenStable();
    expect(f.texto()).toContain('Actualización en curso: 0 de 3 productos enviados.');
    expect(f.boton('Actualizar todos')?.disabled).toBe(true);
    f.harness.fixture.destroy();
  });

  it('sin la tienda vinculada invita a configurarla', async () => {
    const f = await crear(undefined, { ...VINCULADA, vinculada: false });
    expect(f.texto()).toContain('La tienda online no está vinculada');
    expect(
      f.raiz.querySelector('a[href="/config/integraciones/tiendanube/configuracion"]'),
    ).not.toBeNull();
  });

  it('sin permiso de edición de productos no ofrece enviar ni seleccionar', async () => {
    const f = await crear(['parametros:editar']);
    expect(f.boton('Actualizar todos')).toBeUndefined();
    expect(
      f.raiz.querySelector('[aria-label="Seleccionar todas las filas de esta página"]'),
    ).toBeNull();
  });

  it('sin permiso de editar parámetros no ofrece configurar la tienda', async () => {
    const f = await crear(['productos:editar'], { ...VINCULADA, vinculada: false });
    expect(f.texto()).toContain(
      'La vinculación de la tienda se realiza en Configuración › Integraciones',
    );
    expect(
      f.raiz.querySelector('a[href="/config/integraciones/tiendanube/configuracion"]'),
    ).toBeNull();
  });

  it('no muestra las pestañas de Integraciones', async () => {
    const f = await crear();
    expect(f.raiz.querySelector('[role="tab"]')).toBeNull();
    expect(f.raiz.querySelector('h1')?.textContent?.trim()).toBe('Tienda online');
  });
});
