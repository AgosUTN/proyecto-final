import { CuitPipe, formatearCuit } from './cuit.pipe';

describe('Formato del CUIT', () => {
  it('agrega los guiones a los 11 dígitos que devuelve la API', () => {
    const cuit = new CuitPipe();
    expect(cuit.transform('20123456786')).toBe('20-12345678-6');
    expect(cuit.transform('30500010912')).toBe('30-50001091-2');
  });

  it('devuelve una cadena vacía sin valor', () => {
    const cuit = new CuitPipe();
    expect(cuit.transform(null)).toBe('');
    expect(cuit.transform(undefined)).toBe('');
    expect(cuit.transform('')).toBe('');
  });

  it('no modifica un valor que no tiene 11 dígitos', () => {
    expect(formatearCuit('20-12345678-6')).toBe('20-12345678-6');
    expect(formatearCuit('2012345678')).toBe('2012345678');
    expect(formatearCuit('201234567860')).toBe('201234567860');
  });
});
