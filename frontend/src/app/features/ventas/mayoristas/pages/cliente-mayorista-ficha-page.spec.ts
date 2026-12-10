import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { DialogoService, ToastService } from '@shared/ui';
import {
  CuentaCorrienteDto,
  CuotaPendienteDto,
  VentaFilaDto,
} from '../data-access/models/ventas-mayoristas.dto';
import ClienteMayoristaFichaPage from './cliente-mayorista-ficha-page';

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

function cuota(cambios: Partial<CuotaPendienteDto> = {}): CuotaPendienteDto {
  return {
    id: 71,
    ventaId: 412,
    venta: 'V-00412',
    numeroCuota: 2,
    cuotasDeLaVenta: 3,
    importe: 40000,
    importeCobrado: 0,
    saldo: 40000,
    fechaVencimiento: '2026-12-20',
    vencida: false,
    ...cambios,
  };
}

function cuenta(cambios: Partial<CuentaCorrienteDto> = {}): CuentaCorrienteDto {
  return {
    clienteMayoristaId: 5,
    razonSocial: 'Ferretería Del Paraná SRL',
    cuit: '30712345678',
    activo: true,
    condicionIva: 'RESPONSABLE_INSCRIPTO',
    plazoPagoDefault: 30,
    limiteCredito: 500000,
    deuda: 65000,
    creditoDisponible: 435000,
    suspendido: false,
    cuotasPendientes: [
      cuota({ id: 70, numeroCuota: 1, importe: 40000, importeCobrado: 15000, saldo: 25000 }),
      cuota(),
    ],
    ...cambios,
  };
}

const COMPRA: VentaFilaDto = {
  id: 412,
  numero: 'V-00412',
  fecha: '2026-11-14T14:42:00.000Z',
  estado: 'ENTREGADA',
  estadoFacturacion: 'PENDIENTE_FACTURACION',
  canal: 'VENTA_MANUAL_MAYORISTA',
  medioPago: 'TRANSFERENCIA',
  totalNeto: 120000,
  unidades: 24,
  vendedor: 'lgomez',
  cliente: 'Ferretería Del Paraná SRL',
  motivoRechazoFactura: null,
};

const PERMISOS: Permiso[] = ['mayoristas:administrar', 'ventas:leer'];

async function crear(
  datos: CuentaCorrienteDto | null = cuenta(),
  permisos = PERMISOS,
  monto = 40000,
) {
  const abrirDrawer = vi.fn(() => ({ closed: of(monto) }));
  const exito = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'ventas/mayoristas', component: Vacio },
          { path: 'ventas/mayoristas/:id', component: ClienteMayoristaFichaPage },
          { path: 'ventas/mayoristas/:id/editar', component: Vacio },
          { path: 'ventas/mayoristas/:id/venta', component: Vacio },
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
      { provide: DialogoService, useValue: { abrirDrawer } },
      { provide: ToastService, useValue: { exito } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/ventas/mayoristas/5');
  await esperar();
  const raiz = harness.routeNativeElement as HTMLElement;

  const responderCuenta = async (respuesta: CuentaCorrienteDto | null = datos) => {
    const solicitud = backend.expectOne('ventas/mayoristas/5/cuenta-corriente');
    if (respuesta) solicitud.flush({ datos: respuesta });
    else {
      solicitud.flush(
        { status: 404, code: 'NO_ENCONTRADO', mensaje: 'No existe.' },
        { status: 404, statusText: 'Error' },
      );
    }
    await esperar();
  };
  const responderCompras = async (filas: VentaFilaDto[] = [COMPRA]) => {
    const solicitudes = backend.match((r) => r.url === 'ventas');
    for (const req of solicitudes) {
      req.flush({ datos: filas, total: filas.length, pagina: 1, tamanio: 10 });
    }
    await esperar();
    return solicitudes;
  };
  await responderCuenta();

  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const tablas = () => [...raiz.querySelectorAll('app-tabla')] as HTMLElement[];
  const filasDe = (tabla: HTMLElement) =>
    [...tabla.querySelectorAll('tbody tr')].map((f) => f.textContent!.replace(/\s+/g, ' '));
  const enlace = (nombre: string) =>
    [...raiz.querySelectorAll('a')].find((a) => a.textContent?.trim() === nombre);
  const botones = (nombre: string) =>
    [...raiz.querySelectorAll('button')].filter((b) => b.textContent?.trim() === nombre);

  return {
    backend,
    raiz,
    responderCuenta,
    responderCompras,
    texto,
    tablas,
    filasDe,
    enlace,
    botones,
    abrirDrawer,
    exito,
  };
}

describe('ClienteMayoristaFichaPage', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('muestra el crédito del cliente, sus cuotas pendientes y sus compras', async () => {
    const { responderCompras, texto, tablas, filasDe, enlace } = await crear();
    const [compras] = await responderCompras();

    expect(texto()).toContain('Ferretería Del Paraná SRL');
    expect(texto()).toContain('Activo');
    expect(texto()).toContain(
      'CUIT 30-71234567-8. Adeuda $65.000 en 2 cuotas, con un límite de crédito de $500.000.',
    );
    // RNS-CLI-07: la deuda es la suma de los saldos
    expect(texto()).toMatch(/Deuda\s*\$65\.000/);
    expect(texto()).toMatch(/Crédito disponible\s*\$435\.000/);
    expect(texto()).toMatch(/Plazo de pago\s*30 días/);
    expect(texto()).toMatch(/Condición frente al IVA\s*Responsable inscripto/);

    const [cuotas, historial] = tablas();
    const [primera, segunda] = filasDe(cuotas);
    expect(primera).toContain('V-00412');
    expect(primera).toContain('Cuota 1 de 3');
    expect(primera).toContain('20/12/2026');
    expect(primera).toContain('$15.000');
    expect(primera).toContain('$25.000');
    expect(segunda).toContain('Sin cobros');

    expect(compras.request.params.get('clienteMayoristaId')).toBe('5');
    expect(compras.request.params.get('orden')).toBe('fecha');
    expect(compras.request.params.get('direccion')).toBe('desc');
    expect(filasDe(historial)[0]).toContain('V-00412');
    expect(filasDe(historial)[0]).toContain('$120.000');
    expect(filasDe(historial)[0]).toContain('Pendiente de facturación');

    expect(enlace('Registrar venta')?.getAttribute('href')).toBe('/ventas/mayoristas/5/venta');
    expect(enlace('Editar')?.getAttribute('href')).toBe('/ventas/mayoristas/5/editar');
  });

  it('RNS-CLI-05: informa la suspensión por mora y no ofrece registrar una venta', async () => {
    const { responderCompras, texto, enlace } = await crear(
      cuenta({
        suspendido: true,
        cuotasPendientes: [cuota({ vencida: true, fechaVencimiento: '2026-11-20' })],
      }),
    );
    await responderCompras([]);

    expect(texto()).toContain('Suspendido por mora');
    expect(texto()).toContain('El cliente está suspendido por mora.');
    expect(texto()).toContain('Vencida');
    expect(texto()).toContain('1 cuota, 1 vencida');
    expect(enlace('Registrar venta')).toBeUndefined();
    expect(texto()).toContain('El cliente no registra compras');
  });

  it('no ofrece registrar una venta a un cliente sin condición frente al IVA', async () => {
    const { responderCompras, texto, enlace } = await crear(
      cuenta({ condicionIva: null, deuda: 0, creditoDisponible: 500000, cuotasPendientes: [] }),
    );
    await responderCompras([]);

    expect(texto()).toContain('Falta la condición frente al IVA del cliente.');
    expect(texto()).toContain('Sin deuda, con un crédito disponible de $500.000.');
    expect(texto()).toContain('Sin cuotas pendientes de cobro');
    expect(enlace('Registrar venta')).toBeUndefined();
  });

  it('CUU7.5: registra el cobro de una cuota y vuelve a consultar la cuenta corriente', async () => {
    const { backend, responderCompras, responderCuenta, botones, abrirDrawer, exito, texto } =
      await crear();
    await responderCompras();

    botones('Registrar cobro')[1].click();
    await esperar();
    expect(abrirDrawer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: { cuota: expect.objectContaining({ id: 71 }), cliente: 'Ferretería Del Paraná SRL' },
      }),
    );
    const cobro = backend.expectOne('ventas/412/cuotas/71/cobrar');
    expect(cobro.request.body).toEqual({ monto: 40000 });
    cobro.flush({ datos: { cuotas: [{ id: 71, saldo: 0 }] } });
    await esperar();

    expect(exito).toHaveBeenCalledWith('Cobro registrado.');
    await responderCuenta(
      cuenta({ deuda: 25000, creditoDisponible: 475000, cuotasPendientes: [] }),
    );
    expect(texto()).toMatch(/Deuda\s*\$25\.000/);
  });

  it('CUU7.5, camino 1.a: el cobro parcial informa el saldo que conserva la cuota', async () => {
    const { backend, responderCompras, responderCuenta, botones, exito } = await crear(
      cuenta(),
      PERMISOS,
      10000,
    );
    await responderCompras();

    botones('Registrar cobro')[1].click();
    await esperar();
    const cobro = backend.expectOne('ventas/412/cuotas/71/cobrar');
    expect(cobro.request.body).toEqual({ monto: 10000 });
    cobro.flush({ datos: { cuotas: [{ id: 71, saldo: 30000 }] } });
    await esperar();

    expect(exito).toHaveBeenCalledWith(
      'Cobro parcial registrado. La cuota conserva un saldo de $30.000.',
    );
    await responderCuenta();
  });

  it('informa el motivo si el cobro no se registra', async () => {
    const { backend, responderCompras, responderCuenta, botones, texto, exito } = await crear();
    await responderCompras();

    botones('Registrar cobro')[0].click();
    await esperar();
    backend
      .expectOne('ventas/412/cuotas/70/cobrar')
      .flush(
        { status: 409, code: 'VENTA_CUOTA_PAGADA', mensaje: 'Pagada.' },
        { status: 409, statusText: 'Error' },
      );
    await esperar();
    await responderCuenta();

    expect(exito).not.toHaveBeenCalled();
    expect(texto()).toContain('El cobro no se registró.');
    expect(texto()).toContain('La cuota ya está pagada.');
  });

  it('sin permiso para consultar ventas, no muestra las compras', async () => {
    const { backend, tablas, texto } = await crear(cuenta(), ['mayoristas:administrar']);

    expect(backend.match((r) => r.url === 'ventas')).toHaveLength(0);
    expect(tablas()).toHaveLength(1);
    expect(texto()).not.toContain('Compras');
  });

  it('informa que el cliente no existe', async () => {
    const { texto, responderCompras } = await crear(null);
    await responderCompras([]);

    expect(texto()).toContain('El cliente mayorista no existe');
  });
});
