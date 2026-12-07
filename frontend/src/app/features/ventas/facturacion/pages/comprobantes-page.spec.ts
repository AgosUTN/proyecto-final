import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { ComprobanteFilaDto } from '../data-access/models/facturacion.dto';
import ComprobantesPage from './comprobantes-page';

@Component({ template: '' })
class Vacio {}

/**
 * Deja correr la navegación, los efectos y la detección de cambios sin esperar las solicitudes pendientes. El segundo
 * turno da lugar a la detección de cambios que se programa cuando un recurso recibe su respuesta.
 */
const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

function comprobante(cambios: Partial<ComprobanteFilaDto> = {}): ComprobanteFilaDto {
  return {
    id: 8,
    tipo: 'TICKET',
    letra: 'NO_APLICA',
    puntoVenta: 1,
    numero: 31,
    numeroCompleto: '0001-00000031',
    fechaEmision: '2026-11-14T14:42:00.000Z',
    importeNeto: 13388.43,
    importeExento: 0,
    importeIva: 2811.57,
    importeTotal: 16200,
    cuitReceptor: null,
    razonSocialReceptor: null,
    condicionIvaReceptor: null,
    tipoDocumentoReceptor: null,
    numeroDocumentoReceptor: null,
    ventaId: 412,
    venta: 'V-00412',
    comprobanteOriginalId: null,
    comprobanteOriginal: null,
    tipoAutorizacion: null,
    codigoAutorizacion: null,
    fechaVencimientoAutorizacion: null,
    ...cambios,
  };
}

const FILAS: ComprobanteFilaDto[] = [
  comprobante(),
  comprobante({
    id: 9,
    tipo: 'FACTURA',
    letra: 'A',
    numero: 12,
    numeroCompleto: '0001-00000012',
    cuitReceptor: '30712345678',
    razonSocialReceptor: 'Ferretería Del Paraná SRL',
    condicionIvaReceptor: 'RESPONSABLE_INSCRIPTO',
    tipoAutorizacion: 'CAE',
    codigoAutorizacion: '76451238902217',
    fechaVencimientoAutorizacion: '2026-11-24',
  }),
  comprobante({
    id: 10,
    tipo: 'NOTA_CREDITO',
    letra: 'B',
    numero: 3,
    numeroCompleto: '0001-00000003',
    tipoDocumentoReceptor: 'DNI',
    numeroDocumentoReceptor: '30111222',
    comprobanteOriginalId: 7,
    comprobanteOriginal: 'Factura B 0001-00000007',
    tipoAutorizacion: 'SIN_AUTORIZACION',
  }),
];

async function crear(url = '/ventas/facturacion') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ventas/facturacion', component: ComprobantesPage },
        { path: 'ventas/facturacion/pendientes', component: Vacio },
        { path: 'ventas/:id', component: Vacio },
        { path: 'login', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const responder = async (datos = FILAS) => {
    const solicitudes = backend.match((r) => r.url === 'comprobantes');
    for (const req of solicitudes) {
      req.flush({ datos, total: datos.length, pagina: 1, tamanio: 25 });
    }
    await esperar();
    return solicitudes;
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const filas = () =>
    [...raiz.querySelectorAll('tbody tr')].map((f) => f.textContent!.replace(/\s+/g, ' '));
  const cambiar = async (selector: string, valor: string) => {
    const campo = raiz.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
    await esperar();
  };

  return { backend, raiz, responder, texto, filas, cambiar };
}

describe('ComprobantesPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista los comprobantes con su receptor, su venta y su autorización', async () => {
    const { responder, filas, texto, raiz } = await crear();
    const [solicitud] = await responder();

    expect(solicitud.request.params.get('orden')).toBe('fecha');
    expect(solicitud.request.params.get('direccion')).toBe('desc');
    const [ticket, factura, nota] = filas();
    expect(ticket).toContain('Ticket 0001-00000031');
    expect(ticket).toContain('14/11/2026 11:42');
    expect(ticket).toContain('Consumidor final');
    expect(ticket).toContain('V-00412');
    expect(ticket).toContain('$16.200');
    expect(ticket).toContain('No requiere autorización');
    expect(factura).toContain('Factura A 0001-00000012');
    expect(factura).toContain('Ferretería Del Paraná SRL');
    expect(factura).toContain('CUIT 30-71234567-8');
    expect(factura).toContain('Autorizado por ARCA');
    // RNS-CMP-06: el CAE y su vencimiento, que es un día calendario
    expect(factura).toContain('CAE 76451238902217, vencimiento 24/11/2026');
    expect(nota).toContain('Nota de crédito B 0001-00000003');
    expect(nota).toContain('Anula Factura B 0001-00000007');
    expect(nota).toContain('DNI 30111222');
    expect(nota).toContain('Sin autorización de ARCA');
    expect(texto()).toContain('3 comprobantes emitidos');

    const enlaces = [...raiz.querySelectorAll('tbody tr:first-child a')];
    expect(enlaces[0].getAttribute('href')).toBe('/api/comprobantes/8/archivo');
    expect(enlaces[1].getAttribute('href')).toBe('/ventas/412');
  });

  it('filtra por tipo, por autorización y por fechas', async () => {
    const { responder, cambiar } = await crear('/ventas/facturacion?desde=2026-11-01');
    const [inicial] = await responder();
    expect(inicial.request.params.get('desde')).toBe('2026-11-01T00:00:00-03:00');

    await cambiar('#filtro-tipo', 'FACTURA');
    const [porTipo] = await responder([FILAS[1]]);
    expect(porTipo.request.params.get('tipo')).toBe('FACTURA');

    await cambiar('#filtro-autorizacion', 'SIN_AUTORIZACION');
    const [porAutorizacion] = await responder([]);
    expect(porAutorizacion.request.params.get('tipoAutorizacion')).toBe('SIN_AUTORIZACION');
    expect(porAutorizacion.request.params.get('tipo')).toBe('FACTURA');
    expect(TestBed.inject(Router).url).toContain('tipoAutorizacion=SIN_AUTORIZACION');
  });

  it('lleva a las ventas pendientes de facturación desde las pestañas', async () => {
    const { responder, raiz } = await crear();
    await responder();

    const pestana = [...raiz.querySelectorAll('[role="tab"]')].find((p) =>
      p.textContent?.includes('Pendientes de facturación'),
    ) as HTMLElement;
    pestana.click();
    await esperar();

    expect(TestBed.inject(Router).url).toBe('/ventas/facturacion/pendientes');
  });

  it('informa el error de carga y permite reintentar', async () => {
    const { backend, texto, raiz, responder, filas } = await crear();
    backend
      .expectOne((r) => r.url === 'comprobantes')
      .flush(
        { status: 500, code: 'ERROR_INTERNO', mensaje: 'Error interno.' },
        { status: 500, statusText: 'Error' },
      );
    await esperar();

    expect(texto()).toContain('No fue posible cargar los comprobantes');
    const reintentar = [...raiz.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Reintentar'),
    )!;
    reintentar.click();
    await esperar();
    await responder();
    expect(filas()).toHaveLength(3);
  });
});
