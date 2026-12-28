import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject, of } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DialogoService, ToastService } from '@shared/ui';
import { DevolucionDetalleDto } from '../data-access/models/devoluciones.dto';
import DevolucionDetallePage from './devolucion-detalle-page';

@Component({ template: '' })
class Vacio {}

const esperar = async (ms = 0) => {
  await new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => setTimeout(r, 0));
};

const TODOS: Permiso[] = [
  'devoluciones:registrar',
  'devoluciones:verificar',
  'devoluciones:evaluar',
];

function devolucion(cambios: Partial<DevolucionDetalleDto> = {}): DevolucionDetalleDto {
  return {
    id: 12,
    numero: 'D-00012',
    ventaId: 412,
    venta: 'V-00412',
    varianteId: 1,
    producto: 'Copa de vino Bordeaux',
    codigoSku: 'CRI-101-TRA-VID-450',
    color: 'Transparente',
    material: null,
    tamanio: '450 ml',
    cantidadDevuelta: 2,
    motivo: 'DEFECTO_FABRICACION',
    estado: 'PENDIENTE_APROBACION',
    fechaDevolucion: '2026-12-13T15:00:00.000Z',
    importeReembolso: 17800,
    importeEnvioReembolsado: 0,
    canal: 'VENTA_MANUAL_MAYORISTA',
    estadoVenta: 'ENTREGADA',
    estadoFacturacion: 'FACTURADA',
    fechaVenta: '2026-12-01T15:00:00.000Z',
    clienteMayorista: 'Regalería del Litoral S.R.L.',
    cantidadVendida: 4,
    precioUnitarioReembolso: 8900,
    metodoDevolucion: 'DINERO_EFECTIVO',
    metodosDisponibles: ['DINERO_EFECTIVO', 'TRANSFERENCIA_BANCARIA'],
    importeImputadoCuotas: 0,
    evaluacion: null,
    reembolsaEnvioPropuesto: false,
    reintegroPendiente: false,
    importeReintegro: 0,
    totalEnvioVenta: 0,
    aptoReingreso: null,
    observacionesRecepcion: null,
    referenciaReintegro: null,
    fechaProcesamiento: null,
    notaCredito: null,
    ...cambios,
  };
}

async function crear(inicial: DevolucionDetalleDto, permisos: Permiso[] = TODOS) {
  const confirmar = vi.fn(() => of(true));
  const cierre = new Subject<unknown>();
  const abrirDrawer = vi.fn((_componente: unknown, _opciones: { data: unknown }) => ({
    closed: cierre.asObservable(),
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/devoluciones/:id', component: DevolucionDetallePage },
          { path: 'ventas/:id', component: Vacio },
          { path: 'login', component: Vacio },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      {
        provide: AuthStore,
        useValue: { puede: (p: Permiso) => permisos.includes(p), limpiar: () => undefined },
      },
      { provide: DialogoService, useValue: { confirmar, abrirDrawer } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/devoluciones/12');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;
  const responder = async (datos: DevolucionDetalleDto) => {
    await esperar();
    backend.expectOne('devoluciones/12').flush({ datos });
    await esperar();
  };
  await responder(inicial);
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (nombre: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === nombre) as
      HTMLButtonElement | undefined;
  return { backend, responder, texto, boton, abrirDrawer, cierre, confirmar };
}

describe('DevolucionDetallePage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra la línea devuelta, el motivo y la venta', async () => {
    const { texto } = await crear(devolucion());
    expect(texto()).toContain('Devolución D-00012');
    expect(texto()).toContain('Pendiente de aprobación');
    expect(texto()).toContain(
      'Solicitud del 13/12/2026 sobre la venta V-00412: 2 unidades por defecto de fabricación.',
    );
    expect(texto()).toContain('Copa de vino Bordeaux · Transparente · 450 ml');
    expect(texto()).toContain('Regalería del Litoral S.R.L.');
    expect(texto()).toContain('$17.800');
  });

  it('RNS-EVAL-04: quien evalúa aprueba o rechaza desde el drawer', async () => {
    const { backend, responder, boton, abrirDrawer, cierre } = await crear(devolucion());
    const exito = vi.spyOn(TestBed.inject(ToastService), 'exito');
    boton('Evaluar devolución')!.click();
    await esperar();
    expect(abrirDrawer.mock.calls[0]![1].data).toEqual({
      numero: 'D-00012',
      totalEnvio: 0,
      reembolsaEnvioPropuesto: false,
    });
    cierre.next({ devolucionAprobada: true, observaciones: null });
    await esperar();
    const solicitud = backend.expectOne('devoluciones/12/evaluar');
    expect(solicitud.request.body).toEqual({ devolucionAprobada: true, observaciones: null });
    const aprobada = devolucion({ estado: 'APROBADA' });
    solicitud.flush({ datos: aprobada });
    await responder(aprobada);
    expect(exito).toHaveBeenCalledWith('Devolución aprobada.');
  });

  it('cada acción requiere su permiso: el depósito registra la recepción, pero no evalúa', async () => {
    const pendiente = await crear(devolucion(), ['devoluciones:verificar']);
    expect(pendiente.boton('Evaluar devolución')).toBeUndefined();
    expect(pendiente.texto()).toContain('La devolución espera la evaluación de un responsable.');
    TestBed.resetTestingModule();

    const aprobada = await crear(devolucion({ estado: 'APROBADA' }), ['devoluciones:verificar']);
    expect(aprobada.boton('Registrar recepción')).toBeDefined();
    expect(aprobada.boton('Rechazar en la recepción')).toBeUndefined();
  });

  it('una venta pendiente de facturación no admite el reintegro hasta facturarse', async () => {
    const { texto, boton } = await crear(
      devolucion({ estado: 'RECIBIDA', estadoFacturacion: 'PENDIENTE_FACTURACION' }),
    );
    expect(texto()).toContain('La venta está pendiente de facturación.');
    expect(boton('Procesar reintegro')!.disabled).toBe(true);
  });

  it('el reintegro cancela primero las cuotas pendientes y reintegra el resto', async () => {
    const recibida = devolucion({ estado: 'RECIBIDA', importeImputadoCuotas: 10000 });
    const { backend, responder, texto, boton, abrirDrawer, cierre } = await crear(recibida);
    expect(texto()).toContain('Cuotas pendientes canceladas');
    expect(texto()).toContain('$7.800');

    boton('Procesar reintegro')!.click();
    await esperar();
    expect(abrirDrawer.mock.calls[0]![1].data).toMatchObject({ importeImputadoCuotas: 10000 });
    cierre.next({ metodoDevolucion: 'TRANSFERENCIA_BANCARIA', referencia: 'TRF-0091' });
    await esperar();
    const solicitud = backend.expectOne('devoluciones/12/procesar');
    solicitud.flush(
      { status: 409, code: 'DEVOLUCION_REINTEGRO_RECHAZADO', mensaje: '' },
      { status: 409, statusText: 'Conflict' },
    );
    await responder(recibida);
    expect(texto()).toContain('El procesador de pagos rechazó el reintegro.');
  });

  it('la devolución procesada sin nota de crédito la emite de nuevo', async () => {
    const { backend, responder, boton, confirmar } = await crear(
      devolucion({ estado: 'PROCESADA', fechaProcesamiento: '2026-12-13T16:00:00.000Z' }),
    );
    boton('Emitir nota de crédito')!.click();
    await esperar();
    expect(confirmar).toHaveBeenCalled();
    const solicitud = backend.expectOne('devoluciones/12/nota-credito');
    const conNota = devolucion({
      estado: 'PROCESADA',
      notaCredito: { id: 9, denominacion: 'Nota de crédito A 00001-00000009' },
    });
    solicitud.flush({ datos: conNota });
    await responder(conNota);
    expect(boton('Emitir nota de crédito')).toBeUndefined();
  });

  it('el reintegro pendiente del procesador se resuelve con otro método', async () => {
    const nota = { id: 9, denominacion: 'Nota de crédito A 00001-00000009' };
    const pendiente = devolucion({
      estado: 'PROCESADA',
      notaCredito: nota,
      reintegroPendiente: true,
      importeReintegro: 17800,
      metodoDevolucion: 'REINTEGRO_PROCESADOR',
      metodosDisponibles: ['REINTEGRO_PROCESADOR', 'DINERO_EFECTIVO', 'TRANSFERENCIA_BANCARIA'],
    });
    const { backend, responder, texto, boton, abrirDrawer, cierre } = await crear(pendiente);
    const exito = vi.spyOn(TestBed.inject(ToastService), 'exito');
    expect(texto()).toContain('Reintegro pendiente.');
    expect(texto()).toContain('$17.800');

    boton('Resolver reintegro')!.click();
    await esperar();
    expect(abrirDrawer.mock.calls[0]![1].data).toMatchObject({ pendiente: true });
    cierre.next({ metodoDevolucion: 'DINERO_EFECTIVO', referencia: null });
    await esperar();
    const solicitud = backend.expectOne('devoluciones/12/reintegrar');
    expect(solicitud.request.body).toEqual({
      metodoDevolucion: 'DINERO_EFECTIVO',
      referencia: null,
    });
    const resuelta = devolucion({
      estado: 'PROCESADA',
      notaCredito: nota,
      metodoDevolucion: 'DINERO_EFECTIVO',
    });
    solicitud.flush({ datos: resuelta });
    await responder(resuelta);
    expect(exito).toHaveBeenCalledWith('Reintegro registrado.');
    expect(boton('Resolver reintegro')).toBeUndefined();
  });
});
