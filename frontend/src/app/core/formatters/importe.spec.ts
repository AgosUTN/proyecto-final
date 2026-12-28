import { formatearImporte, leerImporte } from './importe';

describe('importe de un campo editable', () => {
  it('formatea con separador de miles y sin el signo de pesos', () => {
    expect(formatearImporte(14900)).toBe('14.900');
    expect(formatearImporte(14900.5)).toBe('14.900,50');
    expect(formatearImporte(0)).toBe('0');
  });

  it('lee un importe con formato argentino', () => {
    expect(leerImporte('14.900')).toBe(14900);
    expect(leerImporte('14.900,50')).toBe(14900.5);
    expect(leerImporte('1.284.600')).toBe(1284600);
    expect(leerImporte(' 12,5 ')).toBe(12.5);
  });

  it('lee un importe escrito sin separador de miles', () => {
    expect(leerImporte('14900')).toBe(14900);
    expect(leerImporte('14900.5')).toBe(14900.5);
    expect(leerImporte('4500,25')).toBe(4500.25);
  });

  it('rechaza un texto que no es un importe', () => {
    expect(leerImporte('')).toBeNull();
    expect(leerImporte('abc')).toBeNull();
    expect(leerImporte('-5')).toBeNull();
    expect(leerImporte('1,2,3')).toBeNull();
  });
});
