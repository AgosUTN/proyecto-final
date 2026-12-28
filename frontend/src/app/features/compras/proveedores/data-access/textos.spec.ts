import { textoDePlazo } from './textos';

describe('Textos de proveedores', () => {
  it('muestra el plazo de entrega en días, o «Inmediato» con cero', () => {
    expect(textoDePlazo(0)).toBe('Inmediato');
    expect(textoDePlazo(1)).toBe('1 día');
    expect(textoDePlazo(15)).toBe('15 días');
  });
});
