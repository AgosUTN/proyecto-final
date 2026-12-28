import { esLectura, modoFormulario } from './lectura';

describe('modoFormulario', () => {
  it('deja en edición una ruta que no informa el modo (alta y edición)', () => {
    expect(modoFormulario(undefined)).toBe('edicion');
    expect(esLectura(modoFormulario(undefined))).toBe(false);
  });

  it('conserva el modo que informa la ruta o el modal', () => {
    expect(modoFormulario('lectura')).toBe('lectura');
    expect(modoFormulario('ficha')).toBe('ficha');
    expect(esLectura(modoFormulario('lectura'))).toBe(true);
  });
});
