import { errorDeDocumento, subtotalDeLinea, sumarImportes } from './documento';

describe('Cálculos de los documentos de compra', () => {
  it('calcula el subtotal y la suma en centavos', () => {
    expect(subtotalDeLinea(3, 19.99)).toBe(59.97);
    expect(subtotalDeLinea(1.5, 10)).toBeNull();
    expect(subtotalDeLinea(null, 10)).toBeNull();
    expect(sumarImportes([0.1, 0.2, null])).toBe(0.3);
  });

  it('admite un PDF o una imagen de hasta 10 MB', () => {
    expect(errorDeDocumento({ type: 'application/pdf', size: 1000 })).toBeNull();
    expect(errorDeDocumento({ type: 'text/plain', size: 1000 })).toContain('PDF');
    expect(errorDeDocumento({ type: 'application/pdf', size: 11 * 1024 * 1024 })).toContain(
      '10 MB',
    );
  });
});
