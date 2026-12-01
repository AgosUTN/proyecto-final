import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { AjustarStock, DatosAjuste } from './ajustar-stock';

const DATOS: DatosAjuste = { producto: 'Copa de vino', codigoSku: 'CRI-077-AMB-350', disponible: 4 };

async function crear(datos: DatosAjuste = DATOS) {
  const ref = { close: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: datos },
      { provide: DialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(AjustarStock);
  await fixture.whenStable();
  const raiz = fixture.nativeElement as HTMLElement;

  const boton = (texto: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent?.trim() === texto) as HTMLButtonElement;
  const elegir = async (texto: string) => {
    boton(texto).click();
    await fixture.whenStable();
  };
  const escribir = async (selector: string, valor: string) => {
    const campo = raiz.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const cantidad = (valor: string) => escribir('input[formControlName="cantidad"]', valor);
  const motivo = (valor: string) => escribir('textarea', valor);
  const confirmar = async () => {
    (raiz.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const resultado = () =>
    [...raiz.querySelectorAll('.ajuste__resultado strong')].map((s) => s.textContent?.trim());
  const errores = () => [...raiz.querySelectorAll('.campo__error')].map((e) => e.textContent?.trim());

  return { ref, raiz, boton, elegir, cantidad, motivo, confirmar, resultado, errores };
}

describe('Ajustar stock (CUU9.5)', () => {
  it('por cantidad contada, muestra la diferencia y cierra con el conteo', async () => {
    const d = await crear();
    await d.elegir('Cantidad contada');
    await d.cantidad('7');
    expect(d.resultado()).toEqual(['4', '+3', '7']);

    await d.motivo('  Conteo mensual del depósito.  ');
    await d.confirmar();
    expect(d.ref.close).toHaveBeenCalledWith({
      modo: 'CONTEO',
      tipo: 'AJUSTE_INVENTARIO',
      cantidad: 7,
      motivo: 'Conteo mensual del depósito.',
    });
  });

  it('por diferencia, admite restar y cierra con la cantidad tal cual', async () => {
    const d = await crear();
    await d.cantidad('-3');
    expect(d.resultado()).toEqual(['4', '−3', '1']);
    await d.motivo('Rotura detectada en el conteo.');
    await d.confirmar();
    expect(d.ref.close).toHaveBeenCalledWith({
      modo: 'DIFERENCIA',
      tipo: 'AJUSTE_INVENTARIO',
      cantidad: -3,
      motivo: 'Rotura detectada en el conteo.',
    });
  });

  it('la pérdida se carga en unidades perdidas, sin forma de carga, y se descuenta', async () => {
    const d = await crear();
    await d.elegir('Pérdida');
    expect(d.boton('Cantidad contada')).toBeUndefined();
    await d.cantidad('2');
    expect(d.resultado()).toEqual(['4', '−2', '2']);
    await d.motivo('Rotura durante la reposición.');
    await d.confirmar();
    expect(d.ref.close).toHaveBeenCalledWith({
      modo: 'DIFERENCIA',
      tipo: 'PERDIDA',
      cantidad: 2,
      motivo: 'Rotura durante la reposición.',
    });
  });

  it('RNS-MOV-02: una pérdida mayor que el disponible muestra el error y bloquea el registro', async () => {
    const d = await crear();
    await d.elegir('Pérdida');
    await d.cantidad('6');
    expect(d.errores()).toContain('La cantidad supera las 4 unidades disponibles.');
    expect(d.resultado()[2]).toBe('−2');
    expect(d.boton('Registrar ajuste').disabled).toBe(true);
    await d.motivo('Rotura.');
    await d.confirmar();
    expect(d.ref.close).not.toHaveBeenCalled();
  });

  it('RNS-MOV-02: una resta mayor que el disponible también se bloquea', async () => {
    const d = await crear();
    await d.cantidad('-5');
    expect(d.errores()).toContain('La resta supera las 4 unidades disponibles.');
    expect(d.boton('Registrar ajuste').disabled).toBe(true);
  });

  it('rechaza una diferencia en 0 y un conteo igual al disponible', async () => {
    const d = await crear();
    await d.cantidad('0');
    expect(d.errores()).toContain('La diferencia no puede ser 0.');

    await d.elegir('Cantidad contada');
    await d.cantidad('4');
    expect(d.errores()).toContain('La cantidad contada coincide con el stock disponible.');
    expect(d.boton('Registrar ajuste').disabled).toBe(true);
  });

  it('rechaza cantidades con decimales', async () => {
    const d = await crear();
    await d.cantidad('1.5');
    expect(d.errores()).toContain('Debe ser un número entero.');
  });

  it('RNS-MOV-03: exige la cantidad y el motivo, y no acepta un motivo en blanco', async () => {
    const d = await crear();
    await d.confirmar();
    expect(d.errores()).toEqual(['Campo obligatorio.', 'Campo obligatorio.']);

    await d.cantidad('2');
    await d.motivo('   ');
    await d.confirmar();
    expect(d.errores()).toEqual(['Campo obligatorio.']);
    expect(d.ref.close).not.toHaveBeenCalled();
  });

  it('sin unidades disponibles, la pérdida lo informa', async () => {
    const d = await crear({ ...DATOS, disponible: 0 });
    await d.elegir('Pérdida');
    await d.cantidad('1');
    expect(d.errores()).toContain('La variante no tiene unidades disponibles.');
  });
});
