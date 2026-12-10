import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DialogoService } from '@shared/ui';
import { VentaFilaDto } from '../data-access/models/facturacion.dto';
import PendientesPage from './pendientes-page';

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

function venta(id: number, cambios: Partial<VentaFilaDto> = {}): VentaFilaDto {
  return {
    id,
    numero: `V-${String(id).padStart(5, '0')}`,
    fecha: '2026-11-14T14:42:00.000Z',
    estado: 'ENTREGADA',
    estadoFacturacion: 'PENDIENTE_FACTURACION',
    canal: 'MOSTRADOR',
    medioPago: 'EFECTIVO',
    totalNeto: 250000,
    unidades: 3,
    vendedor: 'lgomez',
    cliente: 'Ferretería Del Paraná SRL',
    motivoRechazoFactura: null,
    ...cambios,
  };
}

const FILAS: VentaFilaDto[] = [
  venta(410),
  venta(411, { cliente: null }),
  venta(412, { estado: 'PENDIENTE' }),
];

async function crear(permisos: Permiso[] = ['ventas:leer', 'ventas:registrar'], datos = FILAS) {
  const confirmar = vi.fn(() => of(true));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ventas/facturacion', component: Vacio },
        { path: 'ventas/facturacion/pendientes', component: PendientesPage },
        { path: 'ventas/:id', component: Vacio },
        { path: 'login', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      {
        provide: AuthStore,
        useValue: { puede: (p: Permiso) => permisos.includes(p), limpiar: () => undefined },
      },
      { provide: DialogoService, useValue: { confirmar } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/facturacion/pendientes');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const responder = async (filas = datos) => {
    const solicitudes = backend.match((r) => r.url === 'ventas');
    for (const req of solicitudes) {
      req.flush({ datos: filas, total: filas.length, pagina: 1, tamanio: 25 });
    }
    await esperar();
    return solicitudes;
  };
  const [inicial] = await responder();

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const filas = () => [...raiz.querySelectorAll('tbody tr')] as HTMLElement[];
  const casillas = () =>
    [...raiz.querySelectorAll('tbody input[type="checkbox"]')] as HTMLInputElement[];
  const marcar = async (...indices: number[]) => {
    for (const i of indices) casillas()[i].click();
    await esperar();
  };
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === nombre) as
      HTMLButtonElement | undefined;
  const pulsar = async (nombre: string) => {
    boton(nombre)!.click();
    await esperar();
  };

  return {
    backend,
    raiz,
    inicial,
    responder,
    texto,
    filas,
    casillas,
    marcar,
    boton,
    pulsar,
    confirmar,
  };
}

describe('PendientesPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lista solo las ventas pendientes de facturación, de la más antigua a la más reciente', async () => {
    const { inicial, filas, texto } = await crear();

    expect(inicial.request.params.get('estadoFacturacion')).toBe('PENDIENTE_FACTURACION');
    expect(inicial.request.params.get('orden')).toBe('fecha');
    expect(inicial.request.params.get('direccion')).toBe('asc');
    expect(filas()).toHaveLength(3);
    expect(filas()[0].textContent).toContain('V-00410');
    expect(filas()[0].textContent).toContain('Ferretería Del Paraná SRL');
    expect(filas()[0].textContent).toContain('$250.000');
    expect(filas()[1].textContent).toContain('Consumidor final');
    expect(filas()[2].textContent).toContain('Pendiente de cobro');
    expect(texto()).toContain('3 ventas esperan su factura');
  });

  it('decisión VENTA: muestra el motivo del último rechazo de ARCA al emitir la factura', async () => {
    const motivo = '10015: El campo DocNro es inválido';
    const { filas } = await crear(undefined, [
      venta(410, { motivoRechazoFactura: motivo }),
      venta(411),
    ]);

    expect(filas()[0].textContent).toContain('Factura rechazada por ARCA');
    expect(filas()[0].textContent).toContain(motivo);
    expect(filas()[1].textContent).not.toContain('Factura rechazada por ARCA');
  });

  it('factura en lote las ventas seleccionadas e informa las que no se facturaron', async () => {
    const { backend, marcar, pulsar, responder, texto, confirmar, casillas } = await crear();

    await marcar(0, 2);
    await pulsar('Emitir facturas');
    expect(confirmar).toHaveBeenCalledWith(
      expect.objectContaining({ titulo: 'Emitir 2 facturas', accion: 'Emitir facturas' }),
    );
    const solicitud = backend.expectOne('comprobantes/facturar-lote');
    expect(solicitud.request.body).toEqual({ ventaIds: [410, 412] });
    solicitud.flush({
      datos: {
        emitidos: [{ id: 20 }],
        rechazadas: [{ ventaId: 412, code: 'COMPROBANTE_VENTA_NO_FACTURABLE', mensaje: 'No.' }],
      },
    });
    await esperar();
    await responder([FILAS[1], FILAS[2]]);

    expect(texto()).toContain('1 factura emitida.');
    expect(texto()).toContain('1 venta no se facturó.');
    expect(texto()).toMatch(/V-00412\s*\. /);
    expect(casillas().some((c) => c.checked)).toBe(false);
  });

  it('decisión COMPROBANTE: informa las facturas pendientes de autorización y el motivo de un rechazo de ARCA', async () => {
    const { backend, marcar, pulsar, responder, texto } = await crear();

    await marcar(0, 1, 2);
    await pulsar('Emitir facturas');
    backend.expectOne('comprobantes/facturar-lote').flush({
      datos: {
        emitidos: [
          { id: 20, tipoAutorizacion: 'CAE' },
          { id: 21, tipoAutorizacion: 'SIN_AUTORIZACION' },
        ],
        rechazadas: [
          {
            ventaId: 412,
            code: 'COMPROBANTE_AUTORIZACION_RECHAZADA',
            mensaje: 'ARCA rechazó la autorización del comprobante.',
            detalle: '10015: El campo DocNro es inválido',
          },
        ],
      },
    });
    await esperar();
    await responder([FILAS[2]]);

    expect(texto()).toContain('2 facturas emitidas.');
    expect(texto()).toContain('1 factura queda pendiente de autorización de ARCA.');
    expect(texto()).toContain(
      'ARCA rechazó la autorización del comprobante. Motivo informado «10015: El campo DocNro es inválido».',
    );
  });

  it('factura una sola venta con el texto en singular', async () => {
    const { backend, marcar, pulsar, responder, texto, confirmar } = await crear();

    await marcar(1);
    await pulsar('Emitir factura');
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Emitir 1 factura' }));
    backend
      .expectOne('comprobantes/facturar-lote')
      .flush({ datos: { emitidos: [{ id: 21 }], rechazadas: [] } });
    await esperar();
    await responder([FILAS[0], FILAS[2]]);

    expect(texto()).toContain('1 factura emitida.');
    expect(texto()).not.toContain('no se factur');
  });

  it('parte la selección en lotes de 50 ventas', async () => {
    const muchas = Array.from({ length: 60 }, (_, i) => venta(100 + i));
    const { backend, raiz, pulsar, responder, texto } = await crear(undefined, muchas);

    (raiz.querySelector('thead input[type="checkbox"]') as HTMLInputElement).click();
    await esperar();
    await pulsar('Emitir facturas');
    const primero = backend.expectOne('comprobantes/facturar-lote');
    expect(primero.request.body.ventaIds).toHaveLength(50);
    primero.flush({ datos: { emitidos: Array(50).fill({ id: 1 }), rechazadas: [] } });
    await esperar();
    const segundo = backend.expectOne('comprobantes/facturar-lote');
    expect(segundo.request.body.ventaIds).toHaveLength(10);
    expect(segundo.request.body.ventaIds[0]).toBe(150);
    segundo.flush({ datos: { emitidos: Array(10).fill({ id: 1 }), rechazadas: [] } });
    await esperar();
    await responder([]);

    expect(texto()).toContain('60 facturas emitidas.');
  });

  it('informa la falla de la facturación y vuelve a consultar el listado', async () => {
    const { backend, marcar, pulsar, responder, texto } = await crear();

    await marcar(0);
    await pulsar('Emitir factura');
    backend
      .expectOne('comprobantes/facturar-lote')
      .flush(
        { status: 409, code: 'DATOS_FISCALES_INCOMPLETOS', mensaje: 'Faltan datos.' },
        { status: 409, statusText: 'Error' },
      );
    await esperar();
    await responder();

    expect(texto()).toContain('La facturación no se completó.');
  });

  it('sin permiso para registrar ventas, el listado es de consulta', async () => {
    const { casillas, boton } = await crear(['ventas:leer']);

    expect(casillas()).toHaveLength(0);
    expect(boton('Emitir facturas')).toBeUndefined();
  });
});
