import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { CuotaPendienteDto } from '../data-access/models/ventas-mayoristas.dto';
import { CobrarCuota, DatosCobroCuota } from './cobrar-cuota';

const CUOTA: CuotaPendienteDto = {
  id: 70,
  ventaId: 412,
  venta: 'V-00412',
  numeroCuota: 1,
  cuotasDeLaVenta: 3,
  importe: 40000,
  importeCobrado: 15000,
  saldo: 25000,
  fechaVencimiento: '2026-11-20',
  vencida: true,
};

async function crear() {
  const close = vi.fn();
  const datos: DatosCobroCuota = { cuota: CUOTA, cliente: 'Ferretería Del Paraná SRL' };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: datos },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CobrarCuota);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;
  const monto = () => raiz.querySelector('input[formcontrolname="monto"]') as HTMLInputElement;
  const escribir = async (valor: string) => {
    monto().value = valor;
    monto().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const enviar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const texto = () => raiz.textContent?.replace(/\s+/g, ' ') ?? '';
  return { close, monto, escribir, enviar, texto };
}

describe('CobrarCuota', () => {
  it('muestra la cuota y propone cobrar su saldo', async () => {
    const { monto, texto, enviar, close } = await crear();

    expect(texto()).toContain('V-00412, cuota 1 de 3');
    expect(texto()).toContain('20/11/2026');
    expect(texto()).toContain('Vencida');
    expect(texto()).toMatch(/Cobrado\s*\$15\.000/);
    expect(texto()).toMatch(/Saldo\s*\$25\.000/);
    expect(monto().value).toBe('25.000');

    await enviar();
    expect(close).toHaveBeenCalledWith(25000);
  });

  it('CUU7.5, camino 1.a: admite un monto menor que el saldo', async () => {
    const { escribir, enviar, close } = await crear();

    await escribir('10000.5');
    await enviar();

    expect(close).toHaveBeenCalledWith(10000.5);
  });

  it('no admite un monto mayor que el saldo ni uno en cero', async () => {
    const { escribir, enviar, close, texto } = await crear();

    await escribir('25000.01');
    await enviar();
    expect(texto()).toContain('El monto no puede superar el saldo de la cuota, de $25.000.');

    await escribir('0');
    await enviar();
    expect(close).not.toHaveBeenCalled();
  });
});
