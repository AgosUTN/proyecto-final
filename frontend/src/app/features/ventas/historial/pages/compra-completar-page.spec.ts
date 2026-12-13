import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { CompraParaCompletarDto } from '../data-access/models/ventas.dto';
import CompraCompletarPage from './compra-completar-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const VARIANTE = {
  varianteId: 8,
  producto: 'Vela perfumada',
  codigoSku: 'VEL-010',
  color: null,
  material: null,
  tamanio: null,
  disponible: 6,
};

const COMPRA: CompraParaCompletarDto = {
  id: 9,
  numero: '1048',
  fechaCompra: '2026-12-11T19:05:00.000Z',
  fechaActualizacion: '2026-12-11T19:10:00.000Z',
  pagada: true,
  motivo: 'El producto «Vela aromática» no está vinculado.',
  total: 34300,
  totalEnvio: 4500,
  medioPago: 'TRANSFERENCIA',
  medioInformado: 'Transferencia',
  entrega: 'ENVIO',
  url: 'https://bazar.mitiendanube.com/admin/orders/900009',
  lineas: [
    {
      nombre: 'Copa de champagne',
      sku: 'COP-0412-TRA',
      cantidad: 1,
      precioUnitario: 20600,
      origen: 'VINCULADA',
      variante: { ...VARIANTE, varianteId: 3, producto: 'Copa de champagne' },
    },
    {
      nombre: 'Vela aromática',
      sku: null,
      cantidad: 1,
      precioUnitario: 9200,
      origen: null,
      variante: null,
    },
  ],
  receptor: {
    razonSocial: 'Diego Paredes',
    condicionIva: 'CONSUMIDOR_FINAL',
    cuit: null,
    tipoDocumento: 'DNI',
    numeroDocumento: '31456789',
    documentoInformado: null,
  },
  direccion: {
    nombreDestinatario: 'Diego Paredes',
    telefonoContacto: '343 512-7788',
    calle: 'Corrientes',
    numero: '845',
    piso: null,
    codigoPostal: '3100',
    localidad: 'Paraná',
    provincia: null,
    provinciaInformada: 'Litoral',
  },
};

const URL_COMPRA = 'tiendanube/compras/9/para-completar';

async function crear() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/compras/:id/completar', component: CompraCompletarPage },
          { path: 'ventas/:id', component: Vacio },
          { path: 'config/integraciones/tiendanube/compras', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
    ],
  });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/compras/9/completar');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;
  const responder = async (compra: CompraParaCompletarDto = COMPRA) => {
    backend.expectOne(URL_COMPRA).flush({ datos: compra });
    await esperar();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const pulsar = async (nombre: string) => {
    const boton = [...raiz.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === nombre,
    );
    boton!.click();
    await esperar();
  };
  /** Elige el producto del sistema que corresponde al producto sin vincular. */
  const elegir = async () => {
    const buscador = raiz.querySelector('input[role="combobox"]') as HTMLInputElement;
    buscador.focus();
    buscador.value = 'vela';
    buscador.dispatchEvent(new Event('input', { bubbles: true }));
    await esperar(350);
    backend
      .match((r) => r.url === 'stock')
      .forEach((r) => r.flush({ datos: [VARIANTE], total: 1, pagina: 1, tamanio: 12 }));
    await esperar();
    (document.querySelector('[role="option"]') as HTMLElement).click();
    await esperar();
  };
  const elegirProvincia = async () => {
    const provincia = raiz.querySelector('[formcontrolname="provincia"]') as HTMLSelectElement;
    provincia.selectedIndex = [...provincia.options].findIndex(
      (o) => o.textContent?.trim() === 'Entre Ríos',
    );
    provincia.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar();
  };
  return { backend, raiz, responder, texto, pulsar, elegir, elegirProvincia };
}

describe('CompraCompletarPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('decisión COMPRA_TIENDANUBE: muestra lo que cobró la tienda, sin permitir modificarlo', async () => {
    const f = await crear();
    await f.responder();
    expect(f.raiz.querySelector('h1')?.textContent).toBe('Completar la compra n.º 1048');
    expect(f.texto()).toContain('corresponde a «Vela aromática»');
    expect(f.texto()).toMatch(/Cobrado por Tiendanube\s*\$34\.300/);
    expect(f.texto()).toContain('En Tiendanube: Litoral.');
    expect(f.raiz.querySelector('.linea-venta__cantidad')).toBeNull();
  });

  it('exige vincular cada producto antes de registrar la venta', async () => {
    const f = await crear();
    await f.responder();
    await f.pulsar('Registrar venta');
    expect(f.texto()).toContain('Seleccionar el producto que corresponde.');
  });

  it('registra la venta con el producto elegido y la provincia corregida', async () => {
    const f = await crear();
    await f.responder();
    await f.elegir();
    await f.elegirProvincia();
    await f.pulsar('Registrar venta');
    const solicitud = f.backend.expectOne('tiendanube/compras/9/completar');
    expect(solicitud.request.body).toMatchObject({
      fechaActualizacion: COMPRA.fechaActualizacion,
      lineas: [{ varianteId: 3 }, { varianteId: 8 }],
      receptor: { tipoDocumento: 'DNI', numeroDocumento: '31456789', domicilio: null },
      entrega: { direccion: { calle: 'Corrientes', provincia: 'ENTRE_RIOS' } },
    });
    solicitud.flush({
      datos: { id: 9, numero: '1048', venta: { id: 540, numero: 'V-00540', estado: 'ENTREGADA' } },
    });
    await esperar();
    expect(TestBed.inject(Router).url).toBe('/ventas/540');
  });

  it('si la compra cambió en Tiendanube, ofrece consultar sus datos actuales', async () => {
    const f = await crear();
    await f.responder();
    await f.elegir();
    await f.elegirProvincia();
    await f.pulsar('Registrar venta');
    f.backend
      .expectOne('tiendanube/compras/9/completar')
      .flush(
        { status: 409, code: 'TIENDANUBE_COMPRA_MODIFICADA', mensaje: 'Rechazo.' },
        { status: 409, statusText: 'Error' },
      );
    await esperar();
    await f.pulsar('Consultar los datos actuales');
    await f.responder();
    expect(f.texto()).toContain('La compra todavía no está registrada como venta.');
  });

  it('si no es posible consultar la compra, ofrece reintentar', async () => {
    const f = await crear();
    f.backend
      .expectOne(URL_COMPRA)
      .flush(
        { status: 503, code: 'TIENDANUBE_NO_DISPONIBLE', mensaje: 'Rechazo.' },
        { status: 503, statusText: 'Error' },
      );
    await esperar();
    expect(f.texto()).toContain('No fue posible consultar la compra');
    await f.pulsar('Reintentar');
    await f.responder();
    expect(f.texto()).toContain('Completar la compra n.º 1048');
  });
});
