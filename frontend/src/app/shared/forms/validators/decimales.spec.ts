import { FormControl } from '@angular/forms';
import { maxDecimales } from './decimales';

const errores = (max: number, valor: unknown) => maxDecimales(max)(new FormControl(valor));

describe('maxDecimales', () => {
  it('admite enteros y hasta la cantidad de decimales indicada', () => {
    for (const valor of [0, 15, 10.5, 4.25, 100]) expect(errores(2, valor)).toBeNull();
    expect(errores(1, 10.5)).toBeNull();
    expect(errores(0, 15)).toBeNull();
  });

  it('admite valores que en punto flotante no multiplican exacto por 100', () => {
    for (const valor of [19.99, 0.07, 0.29, 1.15, 4.35, 9999999999.97]) {
      expect(Number.isInteger(valor * 100)).toBe(false);
      expect(errores(2, valor)).toBeNull();
    }
  });

  it('rechaza más decimales con el máximo permitido', () => {
    for (const valor of [1.234, 0.001, 1.005, 0.1 + 0.2, 1.5e-7]) {
      expect(errores(2, valor)).toEqual({ decimales: { max: 2 } });
    }
    expect(errores(1, 4.25)).toEqual({ decimales: { max: 1 } });
    expect(errores(0, 10.5)).toEqual({ decimales: { max: 0 } });
  });

  it('no evalúa un valor vacío ni uno que no es un número', () => {
    for (const valor of [null, undefined, '', '1.234', Number.NaN]) expect(errores(2, valor)).toBeNull();
  });
});
