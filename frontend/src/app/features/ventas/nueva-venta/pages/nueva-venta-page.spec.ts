import { Component } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthStore } from '@core/auth/auth.store';
import { Permiso } from '@core/auth/permisos';
import { errorInterceptor } from '@core/http/error.interceptor';
import { CuentaCorrienteDto } from '../data-access/models/nueva-venta.dto';
import NuevaVentaPage, { motivoSinCompra } from './nueva-venta-page';

@Component({ template: '' })
class Vacio {}

const esperar = () => new Promise((r) => setTimeout(r, 0));

const CUENTA: CuentaCorrienteDto = {
  clienteMayoristaId: 7,
  razonSocial: 'Distribuidora Del Sur S.A.',
  cuit: '30712345679',
  activo: true,
  condicionIva: 'RESPONSABLE_INSCRIPTO',
  plazoPagoDefault: 30,
  limiteCredito: 2000000,
  deuda: 750000,
  creditoDisponible: 1250000,
  suspendido: false,
  cuotasPendientes: [],
};

async function crear(
  permisos: Permiso[] = ['ventas:registrar', 'mayoristas:administrar', 'ventas:leer'],
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'ventas/nueva', component: NuevaVentaPage },
        { path: 'ventas/redes-sociales', component: Vacio },
        { path: 'ventas/mayoristas/:id/venta', component: Vacio },
        { path: 'ventas', component: Vacio },
        { path: 'panel', component: Vacio },
      ]),
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: { puede: (p: Permiso) => permisos.includes(p) } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const pagina = await harness.navigateByUrl('/ventas/nueva', NuevaVentaPage);
  const raiz = harness.routeNativeElement as HTMLElement;
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  const boton = (etiqueta: string) =>
    [...raiz.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === etiqueta,
    );
  const backend = TestBed.inject(HttpTestingController);
  /** Elige un cliente como lo hace el selector de referencia y responde su cuenta corriente. */
  const elegirCliente = async (cuenta: CuentaCorrienteDto) => {
    pagina['cliente'].setValue(cuenta.clienteMayoristaId);
    await esperar();
    harness.fixture.detectChanges();
    backend
      .expectOne(`ventas/mayoristas/${cuenta.clienteMayoristaId}/cuenta-corriente`)
      .flush({ datos: cuenta });
    await harness.fixture.whenStable();
  };
  return { harness, raiz, texto, boton, elegirCliente };
}

describe('Ventas › Nueva venta', () => {
  it('con los dos permisos ofrece los dos tipos y continúa a la venta por redes sociales', async () => {
    const f = await crear();
    expect(f.texto()).toContain('Redes sociales');
    expect(f.texto()).toContain('Cliente mayorista');
    expect(f.texto()).toContain(
      'Venta registrada a mano por un pedido recibido en las redes sociales',
    );
    f.boton('Continuar')!.click();
    await f.harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/ventas/redes-sociales');
  });

  it('con un solo permiso deja elegido su tipo, sin el segmentado', async () => {
    const f = await crear(['mayoristas:administrar']);
    expect(f.raiz.querySelector('app-segmentado')).toBeNull();
    expect(f.texto()).toContain('Venta con los precios mayoristas');
    expect(f.boton('Continuar')!.disabled).toBe(true);
    const cancelar = [...f.raiz.querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === 'Cancelar',
    );
    expect(cancelar?.getAttribute('href')).toBe('/panel');
  });

  it('muestra los datos del cliente elegido y continúa a su venta mayorista', async () => {
    const f = await crear(['mayoristas:administrar']);
    await f.elegirCliente(CUENTA);
    expect(f.texto()).toContain('Responsable inscripto');
    expect(f.texto()).toContain('$1.250.000');
    expect(f.texto()).toContain('Ninguna');
    f.boton('Continuar')!.click();
    await f.harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/ventas/mayoristas/7/venta');
    TestBed.inject(HttpTestingController).verify();
  });

  it('RNS-CLI-05: un cliente suspendido por mora no puede continuar', async () => {
    const f = await crear(['mayoristas:administrar']);
    await f.elegirCliente({
      ...CUENTA,
      suspendido: true,
      cuotasPendientes: [
        {
          id: 1,
          numeroCuota: 1,
          importe: 300000,
          importeCobrado: 0,
          importeAcreditado: 0,
          saldo: 300000,
          fechaVencimiento: '2026-11-30',
          vencida: true,
          ventaId: 40,
          venta: 'V-00040',
          cuotasDeLaVenta: 2,
        },
      ],
    });
    expect(f.texto()).toContain('1 cuota, por $300.000');
    expect(f.texto()).toContain('El cliente no puede comprar.');
    expect(f.boton('Continuar')!.disabled).toBe(true);
  });
});

describe('Condición para comprar del cliente mayorista', () => {
  it('exige el cliente activo, sin mora y con su condición frente al IVA', () => {
    expect(motivoSinCompra(CUENTA)).toBeNull();
    expect(motivoSinCompra({ ...CUENTA, activo: false })).toContain('inactivo');
    expect(motivoSinCompra({ ...CUENTA, suspendido: true })).toContain('suspendido por mora');
    expect(motivoSinCompra({ ...CUENTA, condicionIva: null })).toContain('condición frente al IVA');
  });
});
