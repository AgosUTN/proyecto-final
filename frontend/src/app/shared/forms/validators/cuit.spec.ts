import { FormControl } from '@angular/forms';
import { validadorCuit, verificadorCuitValido } from './cuit';

describe('Validador de CUIT', () => {
  it('acepta un dígito verificador correcto, con o sin guiones, incluido el verificador 0', () => {
    expect(verificadorCuitValido('20-12345678-6')).toBe(true);
    expect(verificadorCuitValido('33693450239')).toBe(true);
    expect(verificadorCuitValido('20-20000003-0')).toBe(true);
  });

  it('rechaza un verificador incorrecto y uno cuyo cálculo da 10', () => {
    expect(verificadorCuitValido('20-12345678-7')).toBe(false);
    for (let digito = 0; digito <= 9; digito++) {
      expect(verificadorCuitValido(`20-20000009-${digito}`)).toBe(false);
    }
  });

  it('solo evalúa valores con el formato de 11 dígitos', () => {
    expect(validadorCuit(new FormControl('20-12345678-7'))).toEqual({ cuit: true });
    expect(validadorCuit(new FormControl('20-12345678-6'))).toBeNull();
    expect(validadorCuit(new FormControl(''))).toBeNull();
    expect(validadorCuit(new FormControl('2012345'))).toBeNull();
  });
});
