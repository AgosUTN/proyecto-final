import { FormControl } from '@angular/forms';
import { cuitValido, normalizarCuit, validadorCuit } from './cuit.validator';

describe('Validador de CUIT', () => {
  it('acepta un CUIT con dígito verificador correcto, con o sin guiones', () => {
    expect(cuitValido('30712345671')).toBe(true);
    expect(cuitValido('30-71234567-1')).toBe(true);
    expect(cuitValido('20-12345678-6')).toBe(true);
    expect(cuitValido('27-30111222-5')).toBe(true);
  });

  it('rechaza un dígito verificador incorrecto o un formato distinto', () => {
    expect(cuitValido('30712345670')).toBe(false);
    expect(cuitValido('3071234567')).toBe(false);
    expect(cuitValido('30.71234567.1')).toBe(false);
    expect(cuitValido('3o712345671')).toBe(false);
  });

  it('normaliza el CUIT sin guiones ni espacios', () => {
    expect(normalizarCuit('30-71234567-1')).toBe('30712345671');
    expect(normalizarCuit(' 30 71234567 1 ')).toBe('30712345671');
  });

  it('deja el error cuit en el control y no valida un campo vacío', () => {
    expect(validadorCuit(new FormControl(''))).toBeNull();
    expect(validadorCuit(new FormControl('30712345671'))).toBeNull();
    expect(validadorCuit(new FormControl('30712345670'))).toEqual({ cuit: true });
  });
});
