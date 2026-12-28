import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { diaDeHoy } from '@core/formatters/dia';
import { compromisoDePrueba } from '../data-access/compromiso.fixture';
import { RegistrarPago } from './registrar-pago';

const esperar = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
};

async function crear(cambios: Parameters<typeof compromisoDePrueba>[0] = {}) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: DIALOG_DATA, useValue: compromisoDePrueba(cambios) },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const backend = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(RegistrarPago);
  await esperar();
  const raiz = fixture.nativeElement as HTMLElement;
  backend
    .expectOne((r) => r.url === 'compromisos-pago/7/mora' && r.params.get('fecha') === diaDeHoy())
    .flush({ datos: { fecha: diaDeHoy(), diasAtraso: 13, interesMora: 12.5, total: 1012.5 } });
  await esperar();
  const campo = (control: string) =>
    raiz.querySelector(`[formControlName="${control}"]`) as HTMLInputElement | null;
  const escribir = async (control: string, valor: string) => {
    const destino = campo(control)!;
    destino.value = valor;
    destino.dispatchEvent(new Event('input'));
    destino.dispatchEvent(new Event('blur'));
    await esperar();
  };
  const metodo = async (indice: number) => {
    const select = raiz.querySelector('select') as HTMLSelectElement;
    select.selectedIndex = indice;
    select.dispatchEvent(new Event('change'));
    await esperar();
  };
  const confirmar = async () => {
    raiz.querySelector('form')!.dispatchEvent(new Event('submit'));
    await esperar();
  };
  const pagos = () => backend.match((r) => r.url === 'compromisos-pago/7/pago');
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { raiz, close, campo, escribir, metodo, confirmar, pagos, texto };
}

describe('Registrar el pago de un compromiso', () => {
  it('con dinero, exige el método y sus datos y paga la cuota con su interés', async () => {
    const f = await crear();
    expect(f.texto()).toContain('Interés por 13 días de mora');
    await f.confirmar();
    expect(f.pagos()).toHaveLength(0);
    await f.metodo(1);
    await f.escribir('numeroComprobante', 'TR-100');
    await f.escribir('numeroCuentaBancaria', '285-1234');
    await f.confirmar();
    const [pago] = f.pagos();
    expect(pago.request.body).toEqual({
      fechaPago: diaDeHoy(),
      montoSaldoAFavor: 0,
      metodoPago: 'TRANSFERENCIA',
      numeroComprobante: 'TR-100',
      numeroCuentaBancaria: '285-1234',
      observaciones: null,
    });
    const pagado = compromisoDePrueba({ estado: 'PAGADO' });
    pago.flush({ datos: pagado });
    await esperar();
    expect(f.close).toHaveBeenCalledWith(pagado);
  });

  it('combina el saldo a favor con dinero', async () => {
    const f = await crear();
    await f.escribir('montoSaldoAFavor', '300');
    expect(f.texto()).toContain('712,50');
    await f.metodo(2);
    expect(f.campo('numeroCuentaBancaria')).toBeNull();
    await f.escribir('numeroComprobante', 'R-5');
    await f.confirmar();
    expect(f.pagos()[0].request.body).toMatchObject({
      montoSaldoAFavor: 300,
      metodoPago: 'EFECTIVO',
      numeroCuentaBancaria: null,
    });
  });

  it('cubierto con saldo a favor, no pide el método', async () => {
    const f = await crear({ saldoAFavor: 5000 });
    await f.escribir('montoSaldoAFavor', '1012,5');
    expect(f.raiz.querySelector('select')).toBeNull();
    await f.confirmar();
    expect(f.pagos()[0].request.body).toMatchObject({
      montoSaldoAFavor: 1012.5,
      metodoPago: null,
      numeroComprobante: null,
    });
  });

  it('rechaza un saldo mayor que el disponible', async () => {
    const f = await crear();
    await f.escribir('montoSaldoAFavor', '400');
    expect(f.texto()).toContain('El saldo a favor disponible es');
    await f.confirmar();
    expect(f.pagos()).toHaveLength(0);
  });
});
