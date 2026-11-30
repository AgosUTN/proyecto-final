import { codigoAtributo, codigoTamanio, generarSku } from './sku';

describe('Vista previa del SKU', () => {
  it('toma las tres primeras letras sin tildes ni espacios', () => {
    expect(codigoAtributo('Ámbar claro')).toBe('AMB');
    expect(codigoAtributo('  ')).toBeNull();
  });

  it('usa el número del tamaño cuando el producto mide por capacidad', () => {
    expect(codigoTamanio('1,5 L', true)).toBe('1.5');
    expect(codigoTamanio('Grande', true)).toBeUndefined();
    expect(codigoTamanio('Grande', false)).toBe('GRA');
  });

  it('arma el SKU en mayúsculas y omite los atributos vacíos', () => {
    expect(generarSku('baz-001', { color: 'Azul', tamanio: '250 ml' }, true)).toBe(
      'BAZ-001-AZU-250',
    );
    expect(generarSku('BAZ-001', { material: 'Vidrio' }, false)).toBe('BAZ-001-VID');
    expect(generarSku('BAZ-001', { tamanio: 'Grande' }, true)).toBeNull();
  });
});
