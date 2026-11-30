import { CuitPipe } from './cuit.pipe';

describe('CuitPipe', () => {
  const pipe = new CuitPipe();

  it('agrega los guiones a un CUIT de 11 dígitos', () => {
    expect(pipe.transform('30712345671')).toBe('30-71234567-1');
    expect(pipe.transform('30-71234567-1')).toBe('30-71234567-1');
  });

  it('devuelve el valor sin cambios si no tiene 11 dígitos, y vacío si no hay valor', () => {
    expect(pipe.transform('123')).toBe('123');
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(undefined)).toBe('');
  });
});
