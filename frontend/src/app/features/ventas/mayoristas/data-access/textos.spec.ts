import { textoDeLocalidad, textoDePlazoPago } from './textos';

describe('Textos de clientes mayoristas', () => {
  it('muestra el plazo de pago en días, o «Contado» con cero', () => {
    expect(textoDePlazoPago(0)).toBe('Contado');
    expect(textoDePlazoPago(1)).toBe('1 día');
    expect(textoDePlazoPago(30)).toBe('30 días');
  });

  it('muestra la localidad con el nombre de la provincia', () => {
    expect(textoDeLocalidad('Rosario', 'SANTA_FE')).toBe('Rosario, Santa Fe');
    expect(textoDeLocalidad('Córdoba', 'CORDOBA')).toBe('Córdoba, Córdoba');
  });
});
