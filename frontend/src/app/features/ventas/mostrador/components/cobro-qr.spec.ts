import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '@core/auth/auth.store';
import { errorInterceptor } from '@core/http/error.interceptor';
import { VentaDto } from '../data-access/models/mostrador.dto';
import { CobroQr, DatosCobroQr, INTERVALO_DE_CONSULTA } from './cobro-qr';

const AHORA = new Date('2026-12-13T15:00:00.000Z');
const QR = 'data:image/png;base64,AAAA';
const CONFIRMAR = 'ventas/12/confirmar-cobro';
const CANCELAR = 'ventas/12/cancelar-cobro';

function venta(cambios: Partial<VentaDto> = {}): VentaDto {
  return {
    id: 12,
    numero: 'V-00012',
    estado: 'PENDIENTE',
    totalNeto: 9000,
    cobroEnProceso: true,
    cobro: { qr: QR, vencimiento: '2026-12-13T15:10:00.000Z' },
    comprobantes: [],
    ...cambios,
  } as VentaDto;
}

const COBRADA = venta({ estado: 'ENTREGADA', cobroEnProceso: false, cobro: null });

/** Cuerpo y opciones de un error de la API. */
function fallo(code: string, status = 409) {
  return [
    { status, code, mensaje: code },
    { status, statusText: 'Error' },
  ] as const;
}

function crear(datos: Partial<DatosCobroQr> = {}) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: () => true, limpiar: () => undefined } },
      { provide: DIALOG_DATA, useValue: { venta: venta(), reapertura: false, ...datos } },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(CobroQr);
  fixture.detectChanges();
  const raiz = fixture.nativeElement as HTMLElement;
  const avanzar = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const pulsar = (nombre: string) => {
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.includes(nombre))!.click();
    fixture.detectChanges();
  };
  return { backend, fixture, raiz, close, avanzar, texto, pulsar };
}

describe('CobroQr', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.useRealTimers();
  });

  it('muestra el código, el importe y el tiempo restante hasta el vencimiento', async () => {
    const { raiz, texto, avanzar } = crear();

    expect(raiz.querySelector('img')?.getAttribute('src')).toBe(QR);
    expect(raiz.querySelector('img')?.alt).toBe('Código QR del cobro de la venta V-00012');
    expect(texto()).toContain('$9.000');
    expect(texto()).toContain('Escanear el código con la aplicación de Mercado Pago');
    expect(texto()).toContain('Tiempo restante 10:00');

    await avanzar(1000);
    expect(texto()).toContain('Tiempo restante 9:59');
  });

  it('D04: consulta el resultado cada tres segundos y cierra cuando el cobro se aprueba', async () => {
    const { backend, close, avanzar } = crear();
    backend.expectNone(CONFIRMAR);

    await avanzar(INTERVALO_DE_CONSULTA);
    backend.expectOne(CONFIRMAR).flush({ datos: venta() });
    expect(close).not.toHaveBeenCalled();

    await avanzar(INTERVALO_DE_CONSULTA);
    backend.expectOne(CONFIRMAR).flush({ datos: COBRADA });
    expect(close).toHaveBeenCalledWith({ resultado: 'RESUELTO', venta: COBRADA });
  });

  it('no envía una consulta mientras la anterior no responde', async () => {
    const { backend, avanzar } = crear();

    await avanzar(INTERVALO_DE_CONSULTA * 4);
    // expectOne falla si hay más de una
    backend.expectOne(CONFIRMAR).flush({ datos: venta() });

    await avanzar(INTERVALO_DE_CONSULTA);
    backend.expectOne(CONFIRMAR).flush({ datos: venta() });
  });

  it('deja de consultar al destruirse', async () => {
    const { backend, fixture, avanzar } = crear();
    await avanzar(INTERVALO_DE_CONSULTA);
    const consulta = backend.expectOne(CONFIRMAR);

    fixture.destroy();
    expect(consulta.cancelled).toBe(true);
    await vi.advanceTimersByTimeAsync(INTERVALO_DE_CONSULTA * 3);
    backend.expectNone(CONFIRMAR);
  });

  it('CUU1.2, camino 2.a: cierra con la venta sin cobro cuando el cobro se rechaza', async () => {
    const { backend, close, avanzar } = crear();
    await avanzar(INTERVALO_DE_CONSULTA);
    backend.expectOne(CONFIRMAR).flush(...fallo('VENTA_COBRO_RECHAZADO'));

    expect(close).toHaveBeenCalledWith({
      resultado: 'RECHAZADO',
      venta: venta({ cobroEnProceso: false, cobro: null }),
    });
  });

  it('D04: al vencer el cobro, sigue consultando hasta que se informa el rechazo', async () => {
    const { backend, close, avanzar, texto } = crear({
      venta: venta({ cobro: { qr: QR, vencimiento: '2026-12-13T15:00:02.000Z' } }),
    });

    await avanzar(2000);
    expect(texto()).toContain('El cobro venció. Verificando su resultado.');
    expect(close).not.toHaveBeenCalled();

    await avanzar(1000);
    backend.expectOne(CONFIRMAR).flush(...fallo('VENTA_COBRO_RECHAZADO'));
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ resultado: 'RECHAZADO' }));
  });

  it('«Confirmar cobro» consulta sin esperar el intervalo', async () => {
    const { backend, pulsar, texto, fixture, close } = crear();

    pulsar('Confirmar cobro');
    backend.expectOne(CONFIRMAR).flush({ datos: venta() });
    fixture.detectChanges();

    expect(texto()).toContain('El procesador de pagos todavía no informó el resultado del cobro.');
    expect(close).not.toHaveBeenCalled();
  });

  it('cancela el cobro y cierra con la venta sin cobro', async () => {
    const { backend, pulsar, close } = crear();
    const sinCobro = venta({ cobroEnProceso: false, cobro: null });

    pulsar('Cancelar cobro');
    backend.expectOne(CANCELAR).flush({ datos: sinCobro });

    expect(close).toHaveBeenCalledWith({ resultado: 'CANCELADO', venta: sinCobro });
  });

  it('con una consulta en curso, envía la cancelación cuando responde', async () => {
    const { backend, pulsar, avanzar, close } = crear();
    await avanzar(INTERVALO_DE_CONSULTA);
    const consulta = backend.expectOne(CONFIRMAR);

    pulsar('Cancelar cobro');
    backend.expectNone(CANCELAR);
    consulta.flush({ datos: venta() });

    backend.expectOne(CANCELAR).flush({ datos: venta({ cobroEnProceso: false, cobro: null }) });
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ resultado: 'CANCELADO' }));
  });

  it('si el comprador pagó antes de la cancelación, confirma el cobro y completa la venta', async () => {
    const { backend, pulsar, close } = crear();

    pulsar('Cancelar cobro');
    backend.expectOne(CANCELAR).flush(...fallo('VENTA_COBRO_APROBADO'));
    backend.expectOne(CONFIRMAR).flush({ datos: COBRADA });

    expect(close).toHaveBeenCalledWith({ resultado: 'RESUELTO', venta: COBRADA });
  });

  it('si el procesador no responde, lo informa y sigue consultando', async () => {
    const { backend, avanzar, texto, fixture } = crear();
    await avanzar(INTERVALO_DE_CONSULTA);
    backend.expectOne(CONFIRMAR).flush(...fallo('PAGO_PROCESADOR_NO_DISPONIBLE', 503));
    fixture.detectChanges();
    expect(texto()).toContain('El procesador de pagos no está disponible.');

    await avanzar(INTERVALO_DE_CONSULTA);
    backend.expectOne(CONFIRMAR).flush({ datos: venta() });
    fixture.detectChanges();
    expect(texto()).not.toContain('El procesador de pagos no está disponible.');
  });

  it('ante un error que no se resuelve repitiendo la consulta, espera a «Confirmar cobro»', async () => {
    const { backend, avanzar, texto, fixture, pulsar } = crear();
    await avanzar(INTERVALO_DE_CONSULTA);
    backend.expectOne(CONFIRMAR).flush(...fallo('VENTA_STOCK_INSUFICIENTE'));
    fixture.detectChanges();
    expect(texto()).toContain('El stock disponible de una variante no alcanza');

    await avanzar(INTERVALO_DE_CONSULTA * 2);
    backend.expectNone(CONFIRMAR);

    pulsar('Confirmar cobro');
    backend.expectOne(CONFIRMAR).flush({ datos: COBRADA });
  });

  it('al reabrirse consulta sin esperar y toma de la venta un cobro que ya se resolvió', async () => {
    const { backend, avanzar, close } = crear({ reapertura: true });
    await avanzar(0);
    backend.expectOne(CONFIRMAR).flush(...fallo('VENTA_ESTADO_INVALIDO'));
    backend.expectOne('ventas/12').flush({ datos: COBRADA });

    expect(close).toHaveBeenCalledWith({ resultado: 'RESUELTO', venta: COBRADA });
  });
});
